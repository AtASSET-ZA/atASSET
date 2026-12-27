import ListPagination from '../../components/ListPagination';
import { useEffect, useRef, useState } from 'react';
import type { fuelAssetInsights } from '../../lib/fuel-report';
import styles from './page.module.css';

type Insights = ReturnType<typeof fuelAssetInsights>;
const number = (value: number) => value.toLocaleString('en-ZA', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

type Check = Insights['checks'][number];
export type CorrectionField = Check['field'] | 'assetFuelPercentAfter';

type LinkedSlip = { id: string; assetId: string; slipNumber: string; recordStatus: string; documentDate: string; assetFuelPercentAfter: number | null };
type Props<T extends LinkedSlip> = {
  assetId: string;
  title: string;
  metric: string;
  slips: T[];
  onCorrect?: (id:string)=>void;
  onEdit: (slip: T, field: CorrectionField) => void;
};

const pageSize = 5;
const dateOptions = { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' } as const;

function ReviewFills<T extends LinkedSlip>({assetId, metric, slips, onEdit, onCorrect, data}: Props<T> & {data: Insights}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const linked = new Map(slips.filter(s => s.assetId === assetId && s.recordStatus === 'active').map(s => [s.id, s]));
  const meter = metric === 'hours' ? 'operating hours' : metric === 'km' ? 'kilometres' : 'kilometres or operating hours';
  const checks = data.checks ?? [];
  const [historyPage,setHistoryPage] = useState(0);
  const history = data.fills.slice().reverse();
  const first = historyPage * pageSize;
  function storageLink(check: {id:string}) {
    const fill = data.fills.find(row=>row.id === check.id);
    const params = new URLSearchParams({view: 'storage', storageFill: check.id, fillAsset: assetId});
    if (fill?.storageId) {
      params.set('tank',fill.storageId);
      params.set('history','1');
      params.set('editFill','1');
    }
    return '/fuel?' + params;
  }
  const excluded = data.checks?.some(check => check.field === 'documentTime');
  const rows = checks.map(check => {
    const unit = check.metric === 'hours' ? 'operating hours' : check.metric === 'km' ? 'kilometres' : meter;
    const message = check.field === 'totalAmount' ? 'Check the missing or zero fuel amounts.'
      : check.field === 'reading' && check.reason.startsWith('Record ') ? 'Enter the ' + unit + ' at the time of filling.'
      : check.field === 'reading' && check.reason.startsWith('Check readings that did not increase') ? 'Check that the ' + unit + ' increased between fills.'
      : check.reason;
    return {message, check};
  });
  const count = checks.length || (data.metrics.length || excluded ? 0 : linked.size);
  const start = page * pageSize;
  const pages = Math.ceil(count / pageSize);
  async function edit(id: string, field: CorrectionField) {
    setError(false);
    const slip = linked.get(id);
    if (slip) return onEdit(slip, field);
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const response = await fetch('/api/fuel?' + new URLSearchParams({insightsAsset: assetId, reviewSlip: id}),
        {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw Error();
      const result: {slip: T} = await response.json();
      if (result.slip.id !== id || result.slip.assetId !== assetId || result.slip.recordStatus !== 'active') throw Error();
      if (!controller.signal.aborted) onEdit(result.slip, field);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return <>
    {excluded && <p>Same-day fills with an unclear order were excluded from consumption.</p>}
    {!data.metrics.length && <p>{checks.length
      ? 'No complete interval yet. Review the flagged fills.'
      : 'Record two full tanks (100%) and the ' + meter + ' at each fill.'}</p>}
    <div className={styles.consumptionFooter}>
      <ConsumptionHelp data={data} metric={metric}>
        <details className={styles.fillReview}>
          <summary>Fill history ({history.length})</summary>
          <ul>{history.slice(first,first+pageSize).map(fill=><li key={fill.id}>
            <div><strong>{fill.time === null ? 'Unknown date' : new Date(fill.time).toLocaleDateString('en-GB',dateOptions)} · {fill.source}</strong>
              <p>{number(fill.litres)} L · {fill.reading == null ? 'No reading' : fill.reading.toLocaleString('en-ZA') + ' ' + fill.metric}
              {fill.level != null && ' · ' + fill.level + '% full'}</p>
              <p>{fill.outcome}</p>
            </div>
            {fill.slipId ? <button type="button" disabled={loading} className={styles.slipEditSection}
              onClick={()=>void edit(fill.slipId!,checks.find(c=>c.id===fill.id)?.field ?? 'review')}>Edit slip</button>
              : onCorrect ? <button type="button" className={styles.slipEditSection} onClick={()=>onCorrect(fill.id)}>Edit fuel use</button>
              : <a className={styles.slipEditSection} href={storageLink(fill)}>Edit fuel use</a>}
          </li>)}</ul>
          {history.length > pageSize && <ListPagination compact label="Fill history" itemLabel="fill" itemCount={history.length}
            page={historyPage+1} pageSize={pageSize} pageCount={Math.ceil(history.length/pageSize)} onPageChange={n=>setHistoryPage(n-1)}/>}
        </details>
        {error && <p role="alert">Couldn’t open this slip. Refresh the register and try again.</p>}
      </ConsumptionHelp>
      {count > 0 && <button type="button" className={styles.reviewToggle} aria-expanded={open} disabled={loading}
        onClick={() => { setOpen(!open); setPage(0); setError(false); }}>
        {open ? 'Hide review' : 'Review ' + count + (count === 1 ? ' fill' : ' fills')}
      </button>}
    </div>
    {open && <div className={styles.fillReview}>
      {!checks.length && <p>Only mark a tank as 100% if it was filled completely. If these levels are correct, record the next full fill.</p>}
      <ul>
        {!checks.length && Array.from(linked.values()).slice(start, start + pageSize).map(slip => (
          <li key={slip.id}>
            <div>{slip.documentDate}{slip.slipNumber && ' · ' + slip.slipNumber}
              <p>After filling · {slip.assetFuelPercentAfter == null ? 'Not recorded' : slip.assetFuelPercentAfter + '%'}</p>
            </div>
            <button type="button" className={styles.slipEditSection} onClick={() => onEdit(slip, 'assetFuelPercentAfter')}>Edit slip</button>
          </li>
        ))}
        {rows.slice(start, start + pageSize).map(({message, check}) => {
          const id = check.slipId;
          const slip = id ? linked.get(id) : undefined;
          return <li key={check.id}>
            <div><strong>{check.source}{slip?.slipNumber && ' · ' + slip.slipNumber}</strong>
              {check.time !== null && ' · ' + new Date(check.time).toLocaleDateString('en-GB', dateOptions)}
            </div>
            <div>{message}</div>
            {id ? <button type="button" disabled={loading} className={styles.slipEditSection}
              onClick={() => void edit(id, check.field)}>Edit slip</button>
              : onCorrect ? <button type="button" className={styles.slipEditSection} onClick={()=>onCorrect(check.id)}>Edit fuel use</button>
              : <a className={styles.slipEditSection} href={storageLink(check)}>Edit fuel use</a>}
          </li>;
        })}
      </ul>
      {error && <p role="alert">Couldn’t open this slip. Refresh the register and try again.</p>}
      {count > 0 && <ListPagination compact label="Fuel records to review" itemCount={count} itemLabel="record"
        page={page + 1} pageCount={pages} pageSize={pageSize} disabled={loading} onPageChange={next => setPage(next - 1)} />}
    </div>}
  </>;
}

function ConsumptionHelp({data, metric,children}: {data: Insights; metric: string; children?:React.ReactNode}) {
  return <details className={styles.consumptionHelp}>
    <summary>How is this calculated?</summary>
    {data.metrics.map(m => {
      const km = m.metric === 'km';
      const readings = m.readings ?? [];
      const pairs = readings.map(r => r.startReading.toLocaleString('en-ZA') + ' → ' + r.endReading.toLocaleString('en-ZA') + ' ' + m.metric);
      return <div key={m.metric}>
        <p><strong>{m.litres.toLocaleString('en-ZA', {minimumFractionDigits:2, maximumFractionDigits:3})} L ÷ {m.usage.toLocaleString('en-ZA')} {m.metric}
          {km ? ' × 100' : ''} ≈ {number(m.average)} {km ? 'L/100 km' : 'L/hour'}</strong></p>
        {pairs.length === 1 && <p>Meter readings · {pairs[0]}</p>}
        {pairs.length > 1 && <details>
          <summary>Meter readings · {pairs.length} intervals</summary>
          {pairs.map((pair,i) => <p key={i}>{pair}</p>)}
        </details>}
        {m.cost === null ? <p>Cost per {km ? 'km' : 'hour'} is unavailable because fuel costs are missing or zero.</p>
          : m.priced < m.intervals && <p>Cost uses {m.priced} of {m.intervals} intervals with complete prices.</p>}
      </div>;
    })}
    {!data.metrics.length && <p>{metric === 'hours' ? 'Litres ÷ hours worked = L/hour.'
      : metric === 'km' ? 'Litres ÷ kilometres travelled × 100 = L/100 km.'
      : 'Divide litres by hours worked, or by kilometres travelled and multiply by 100.'}</p>}
    {children}
    <p>We count all fuel added after one full tank through the next full tank. This includes partial fills, slips and storage fills, even for non-work use.</p>
  </details>;
}

function AssetCapacity({assetId,value,refresh}:{assetId:string;value:number|null;refresh:()=>void}) {
  const [litres,setLitres] = useState(String(value ?? ''));
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/fuel',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({assetId,litres:litres === '' ? null : Number(litres)})});
      if (!response.ok) throw Error();
      refresh();
    } catch { setMessage('Could not save capacity. Check the litres and try again.'); }
    finally { setBusy(false); }
  }
  return <details className={styles.assetCapacity}>
    <summary>Asset tank capacity · {value == null ? 'Optional' : value.toLocaleString('en-ZA') + ' L'}</summary>
    <p>Enter the combined capacity of the asset’s fuel tanks. Leave blank if unknown. This checks past and future fills.</p>
    <label>Capacity (L) <input type="number" inputMode="decimal" min="0.001" step="0.001" value={litres}
      onChange={e=>{setMessage('');setLitres(e.target.value);}} /></label>
    <button type="button" className={styles.slipEditSection} disabled={busy || litres===String(value??'') ||
      (litres!=='' && !(Number(litres)>=0.001 && Number(litres)<1e9))} onClick={()=>void save()}>
      {busy ? 'Saving…' : litres ? 'Save capacity' : 'Remove capacity'}</button>
    {message && <p role="alert">{message}</p>}
  </details>;
}

export function FuelAssetInsights<T extends LinkedSlip>({assetId, title, metric, slips, onEdit, onCorrect}: Props<T>) {
  const [data, setData] = useState<Insights | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setData(null);
    async function load() {
      const response = await fetch('/api/fuel?insightsAsset=' + encodeURIComponent(assetId), {
        credentials: 'include', cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const result: Insights = await response.json();
      if (!Array.isArray(result.metrics) || !Array.isArray(result.issues)) throw Error();
      if (!controller.signal.aborted) setData(result);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [assetId, attempt, slips]);
  return <section className={styles.fuelInsights} aria-label={title ? 'Fuel consumption · ' + title : 'Asset fuel consumption'} aria-live="polite">
    <h4>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M2 21h14M4 21V4q0-1 1-1h8q1 0 1 1v17M4 10h10m0 3h2q1 0 1 1v3a2 2 0 0 0 4 0V8l-4-4m4 7h-2V6"/>
      </svg>
      Fuel consumption
    </h4>
    {failed ? <p>Couldn’t load fuel use. <button type="button" className={styles.slipEditSection}
      onClick={() => retry(n => n+1)}>Try again</button></p> : !data ? <p>Checking fill history…</p> : <>
      <strong className={styles.fuelReliability} data-status={data.status}>{data.status}</strong>
      {data.status === 'Reliable' && <p>No inconsistencies detected in recorded fills. Unrecorded fuel can still affect this average.</p>}
      {data.fills.some(fill=>fill.outcome.startsWith('Waiting')) && <p>Partial fills will count after the next full tank.</p>}
      {data.metrics.map(m => {
        const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
        const costUnit = m.metric === 'km' ? 'km' : 'hour';
        return <div key={m.metric}>
          <dl className={styles.consumptionMetrics}>
            <div><dt>Average consumption</dt><dd>{number(m.average)} {unit}</dd></div>
            <div><dt>{m.metric === 'km' ? 'Distance travelled' : 'Hours worked'}</dt>
              <dd>{m.usage.toLocaleString('en-ZA')} {m.metric}</dd></div>
            <div><dt>Fuel cost per {costUnit}</dt><dd>{m.cost === null ? 'Unavailable' : 'R' + number(m.cost) + '/' + costUnit}</dd></div>
          </dl>
          {m.low && <p className={styles.fuelWatch}>Lower consumption · {number(m.rate)} {unit} on the latest interval.
            Check for a missed fill or lighter work. The recorded litres still count.</p>}
          {m.high && <p className={styles.fuelWatch}>Check higher consumption · {number(m.rate)} {unit} on the latest fill interval.</p>}
        </div>;
      })}
      <AssetCapacity assetId={assetId} value={data.capacity} refresh={()=>retry(n=>n+1)} />
      <ReviewFills assetId={assetId} metric={metric} title={title} slips={slips} onEdit={onEdit} onCorrect={onCorrect} data={data} />
    </>}
  </section>;
}

type StorageFill = {
  storageId: string; tank: string; asset: string; date: string; time: string | null;
  litres: number; operator: string; reading: number | null; metric: string; level: number | null;
};

export function StorageFillReview({id, assetId, tanks, onManage}: {
  id: string; assetId: string; tanks: string[]; onManage: (id: string) => void;
}) {
  const [fill, setFill] = useState<StorageFill | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch('/api/fuel?' + new URLSearchParams({insightsAsset: assetId, storageFill: id}),
        {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw Error();
      const result: StorageFill = await response.json();
      if (!controller.signal.aborted) setFill(result);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, assetId]);
  return <section className={styles.fuelInsights} aria-label="Selected storage fill" aria-live="polite">
    {failed ? <p>Couldn’t open this fill. It may no longer be available.</p> : !fill ? <p>Opening storage fill…</p> : <>
      <h4>{fill.tank} · {fill.asset}</h4>
      <dl className={styles.consumptionMetrics}>
        <div><dt>Fill date and time</dt><dd>{fill.time === null
          ? new Date(fill.date).toLocaleString('en-GB', {...dateOptions, hour:'2-digit', minute:'2-digit'})
          : fill.date + (fill.time ? ' · ' + fill.time.slice(0,5) : '')}</dd></div>
        <div><dt>Fuel issued</dt><dd>{fill.litres} L</dd></div>
        <div><dt>Meter reading</dt><dd>{fill.reading == null ? 'Not recorded' : fill.reading + ' ' + fill.metric}</dd></div>
        <div><dt>After filling</dt><dd>{fill.level == null ? 'Not recorded' : fill.level + '%'}</dd></div>
        <div><dt>Operator</dt><dd>{fill.operator || 'Not recorded'}</dd></div>
      </dl>

      {tanks.includes(fill.storageId) && <button type="button" className={styles.slipEditSection}
        onClick={() => onManage(fill.storageId)}>Open fuel history</button>}
    </>}
    <a className={styles.slipEditSection} href="/fuel?view=slips">Back to Fuel Slips</a>
  </section>;
}
