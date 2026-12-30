import { appRealmForPath } from './app-realm.ts';

function reportUrl(value: string): URL {
  const url = new URL(value, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
    throw new Error('This report link is not available.');
  }
  return url;
}

async function fetchReport(url: URL, body?: FormData): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(url.href, {
      method: body ? 'POST' : 'GET',
      body,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      headers: { 'x-aim4price-client-realm': appRealmForPath(window.location.pathname) ?? 'website' },
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error('Your session has expired. Sign in again in the original tab, then retry.');
      if (response.status === 403) throw new Error('This account does not have permission to open this report.');
      if (response.status === 409 && url.pathname === '/api/my-invoices/report') throw new Error('The costs changed. Refresh the ledger and try again.');
      if (response.status === 409 && url.pathname.endsWith('/maintenance/report')) throw new Error('The records changed. Refresh Maintenance and download again.');
      if (response.status === 404) throw new Error('This report or asset is no longer available.');
      throw new Error('Unable to prepare the report. Please try again.');
    }
    return response;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The report took too long to prepare. Please try again.');
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function showReportStatus(reportWindow: Window, message: string, retry?: () => void): void {
  if (reportWindow.closed) return;
  const doc = reportWindow.document;
  doc.title = retry ? 'Report unavailable' : 'Preparing report';
  doc.body.replaceChildren();
  doc.body.style.cssText = 'margin:0;padding:48px 24px;background:#edf4f0;color:#103f35;font:16px/1.5 "Segoe UI",sans-serif';
  const panel = doc.createElement('main');
  panel.style.cssText = 'max-width:640px;margin:auto;padding:28px;background:white;border:1px solid #b9d0c5;border-radius:10px';
  const heading = doc.createElement('h1');
  heading.style.cssText = 'margin:0 0 12px;font-size:24px';
  heading.textContent = retry ? 'Report unavailable' : 'Preparing your report';
  const text = doc.createElement('p');
  text.setAttribute('role', retry ? 'alert' : 'status');
  text.textContent = message;
  panel.append(heading, text);
  const addButton = (label: string, action: () => void) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.style.cssText = 'margin:8px 8px 0 0;padding:12px 20px;border:1px solid #b9d0c5;border-radius:24px;background:#103f35;color:#fff;cursor:pointer;font:inherit';
    button.onclick = action;
    panel.append(button);
  };
  if (retry) addButton('Retry', retry);
  addButton('Close', () => reportWindow.close());
  doc.body.append(panel);
}

/**
 * Claim the tab during the click, then fetch from the originating website/app.
 * A blank-tab navigation loses the realm header and can cause middleware to
 * strip ambiguous cookies. Never change server authentication to work around it.
 * The boolean reports popup availability; loading failures stay in the tab.
 */
export function openCanonicalReportUrl(url: string, preparedWindow?: Window, body?: FormData): boolean {
  if (typeof window === 'undefined') return false;
  const target = reportUrl(url);
  // A real same-origin page lets browsers associate workbook downloads with
  // the site. Keep all report filters and credentials out of the shell URL.
  const hosted = !preparedWindow && target.pathname === '/api/maintenance/report' && target.searchParams.get('format') === 'html';
  const reportWindow = preparedWindow ?? (hosted
    ? window.open('/maintenance-report-preview.html', '_blank')
    : window.open('', '_blank'));
  if (!reportWindow) return false;
  reportWindow.opener = null;

  const prepare = async () => {
    showReportStatus(reportWindow, 'This may take a moment.');
    try {
      const response = await fetchReport(target, body);
      if (!response.headers.get('content-type')?.includes('text/html')) {
        throw new Error('The report could not be prepared. Please try again.');
      }
      const html = await response.text();
      if (reportWindow.closed) return;
      reportWindow.document.open();
      reportWindow.document.write(html);
      reportWindow.document.close();
      // File downloads in the preview use the originating session as well.
      reportWindow.document.addEventListener('click', (event) => {
        const anchor = (event.target as Element | null)?.closest?.('a');
        if (!anchor) return;
        const href = new URL(anchor.href, window.location.href);
        if (href.origin !== window.location.origin || !href.pathname.startsWith('/api/')) return;
        const pdf = anchor.hasAttribute('data-report-pdf') && href.searchParams.get('format') === 'pdf';
        if (!pdf && href.searchParams.get('format') !== 'xlsx') return;
        event.preventDefault();
        if (!pdf && href.pathname === '/api/maintenance/report') {
          void savePreviewWorkbook(anchor, href.href);
          return;
        }
        // Fetch with the original session, but start the download in the visible preview.
        const download = pdf ? downloadCanonicalReportPdf(href.href) : downloadCanonicalReportFile(href.href, reportWindow.document);
        void download.catch((error) => {
          reportWindow.alert(error instanceof Error ? error.message : 'Unable to download the report.');
        });
      });
    } catch (error) {
      showReportStatus(reportWindow, error instanceof Error ? error.message : 'Unable to open the report.', () => { void prepare(); });
    }
  };
  if (hosted) {
    // The returned window initially contains about:blank. Only write to the
    // expected page after navigation, never to a redirect or unrelated tab.
    const deadline = Date.now() + 30_000;
    const waitForPreview = () => {
      if (reportWindow.closed) return;
      try {
        const doc = reportWindow.document;
        if (reportWindow.location.pathname === '/maintenance-report-preview.html'
          && doc.readyState === 'complete' && doc.getElementById('maintenance-report-preview')) {
          void prepare();
          return;
        }
        if (Date.now() < deadline) window.setTimeout(waitForPreview, 100);
      } catch {
        // The user navigated away to a different origin.
      }
    };
    waitForPreview();
  } else {
    void prepare();
  }
  return true;
}

async function fetchWorkbook(url: string, body?: FormData) {
  const response = await fetchReport(reportUrl(url), body);
  if (!response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) {
    throw new Error('The spreadsheet could not be prepared. Please try again.');
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? 'atASSET-report.xlsx';
  return { blob: await response.blob(), filename };
}

// Keep a real download link available if the browser blocks a scripted save.
async function savePreviewWorkbook(anchor: HTMLAnchorElement, url: string): Promise<void> {
  if (anchor.getAttribute('aria-busy') === 'true') return;
  const doc = anchor.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const status = doc.querySelector('.assetReportScreenText');
  const original = 'Download Excel';
  const hint = 'Save or print this report.';
  status?.setAttribute('role', 'status');
  anchor.setAttribute('aria-busy', 'true');
  anchor.textContent = 'Preparing Excel…';
  try {
    const { blob, filename } = await fetchWorkbook(url);
    if (view.closed || !anchor.isConnected) return;
    const objectUrl = view.URL.createObjectURL(blob);
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.textContent = 'Save Excel';
    if (status) status.textContent = 'Workbook ready. If the download didn’t start, select Save Excel.';
    view.setTimeout(() => {
      view.URL.revokeObjectURL(objectUrl);
      anchor.href = url;
      anchor.removeAttribute('download');
      anchor.textContent = original;
      if (status) status.textContent = hint;
    }, 60_000);
    anchor.click();
  } catch (error) {
    anchor.textContent = 'Retry Excel';
    const message = error instanceof Error ? error.message : 'Unable to download the report.';
    if (status) status.textContent = message;
    else if (!view.closed) view.alert(message);
  } finally {
    anchor.removeAttribute('aria-busy');
  }
}

/** Download Excel through the same originating session, including Manager App. */
export async function downloadCanonicalReportFile(url: string, destination: Document = document, body?: FormData): Promise<void> {
  const { blob, filename } = await fetchWorkbook(url, body);
  const blobUrl = URL.createObjectURL(blob);
  const link = destination.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  destination.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

/** Submit an already-enriched estimate form through the originating account. */
export function submitCanonicalReportForm(form: HTMLFormElement): void {
  const target = reportUrl(form.action);
  if (target.pathname !== '/api/valuation/report') throw new Error('This estimate report is not available.');
  const reportWindow = window.open('', form.target || '_blank');
  if (!reportWindow) throw new Error('Allow pop-ups for atASSET, then try again.');
  openCanonicalReportUrl(target.href, reportWindow, new FormData(form));
}

/** Keep PDF downloads in the originating authenticated app/website session. */
export async function downloadCanonicalReportPdf(url:string):Promise<void>{
 const response=await fetchReport(reportUrl(url));
 if(!response.headers.get('content-type')?.includes('application/pdf'))throw new Error('The PDF could not be prepared. Please try again.');
 const blobUrl=URL.createObjectURL(await response.blob());
 const link=document.createElement('a');link.href=blobUrl;
 link.download=response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]||'asset-history.pdf';
 document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(blobUrl),60_000);
}
