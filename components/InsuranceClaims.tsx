'use client';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  blankClaim,
  claimIssue,
  claimSummary,
  displayDate,
  statuses,
  todayZA,
  maxBytes,
  type Claim,
  type ClaimHistory,
  type ClaimDetails,
} from '../lib/insurance-claims';
import { PaperworkHeaderContext } from './asset-register/paperworkCardLayout';
import { createPortal } from './WebsitePortal';
import PaperworkDiscardDialog from './PaperworkDiscardDialog';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import WholeRowGrid from './WholeRowGrid';
import styles from '../app/asset-register/page.module.css';
import ui from './AssetPaperworkFields.module.css';
import css from './InsuranceClaims.module.css';

export function useClaimHistory(assetId?: string, sharedUrl?: string) {
  const url = sharedUrl ?? (assetId ? '/api/asset-register/' + encodeURIComponent(assetId) + '/claims' : '');
  const [history, setHistory] = useState<ClaimHistory & { canEdit?: boolean }>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setHistory(undefined);
    setFailed(false);
    fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!Array.isArray(result.claims)) throw Error();
        if (!controller.signal.aborted) setHistory(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [url, attempt]);
  return {
    url,
    history,
    setHistory,
    readOnly: !!sharedUrl && history?.canEdit !== true,
    failed,
    reload: () => retry((n) => n + 1),
  };
}

const money = (value: string | number) =>
  'R ' + Number(value).toLocaleString('en-GB', { maximumFractionDigits: 2 }).replaceAll(',', ' ');
const incident = 'Incident details',
  insurance = 'Insurer & reference',
  description = 'Description',
  financial = 'Financial details',
  documents = 'Photos & documents',
  status = 'Claim status';
const sections = [
  [incident, 'Date, location and type of loss', 'calendar'],
  [insurance, 'Insurer, policy and claim number', 'shield'],
  [description, 'What happened?', 'receipt'],
  [financial, 'Claim amount, excess and settlement', 'wallet'],
  [documents, 'Add photos, quotes or reports', 'camera'],
  [status, 'Draft', 'clock'],
] as const;
function Badge({ value }: { value: string }) {
  return (
    <span className={css.badge} data-status={value}>
      {value}
    </span>
  );
}

export default function InsuranceClaims({
  source,
  footerHost,
  closeRef,
  back,
  insurer,
  policy,
}: {
  source: ReturnType<typeof useClaimHistory>;
  footerHost?: HTMLElement | null;
  closeRef: MutableRefObject<(() => void) | null>;
  back: () => void;
  insurer: string;
  policy: string;
}) {
  const { history, url, readOnly } = source;
  const headerHost = useContext(PaperworkHeaderContext);
  const heading = useRef<HTMLHeadingElement>(null);
  const [edit, setEdit] = useState<Claim>();
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [step, setStep] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [remove, setRemove] = useState(false);
  const claims = history?.claims ?? [];
  const summary = claimSummary(claims);
  const title =
    step || (edit ? (readOnly ? 'Claim details' : edit.id ? 'Edit claim' : 'Add claim') : 'Claims history');
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  function open(value?: Claim) {
    if (conflict) {
      source.reload();
      setConflict(false);
    }
    setEdit(value);
    setDirty(false);
    setStep('');
    setFiles([]);
    setError('');
    setDiscard(false);
    setRemove(false);
  }
  function goBack() {
    if (busy) return;
    setError('');
    if (step) setStep('');
    else if (!edit) back();
    else if (dirty) setDiscard(true);
    else open();
  }
  useLayoutEffect(() => {
    closeRef.current = goBack;
    return () => {
      closeRef.current = null;
    };
  });
  function change(patch: Partial<Claim>) {
    if (edit) setEdit({ ...edit, ...patch });
    setDirty(true);
    setError('');
  }
  async function save(action: 'save' | 'remove' | 'confirm' | 'clear') {
    if (readOnly || !history || busy) return;
    const body = new FormData();
    body.set('revision', String(history.revision));
    body.set('action', action);
    if (edit) {
      body.set('id', edit.id);
      if (action === 'save') {
        const issue = claimIssue(edit);
        if (issue) {
          setError(issue);
          return;
        }
        for (const key of Object.keys(blankClaim) as (keyof ClaimDetails)[]) body.set(key, edit[key]);
        edit.files.forEach((f) => body.append('keep', f.id));
        files.forEach((file) => body.append('upload', file));
      }
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(url, { method: 'PUT', body });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          if (edit) setConflict(true);
          else source.reload();
        }
        setError(result.error || 'Could not save. Try again.');
        return;
      }
      source.setHistory(result);
      open();
    } catch {
      setError('Could not confirm the save. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  function field(key: keyof ClaimDetails, label: string, type = 'text') {
    if (!edit) return null;
    const props = {
      value: edit[key],
      onChange: (e: { target: { value: string } }) => change({ [key]: e.target.value }),
    };
    return (
      <label className={ui.field}>
        <span>{label}</span>
        {type === 'textarea' ? (
          <textarea rows={5} maxLength={2000} {...props} />
        ) : (
          <input
            type={type === 'money' ? 'text' : type}
            max={type === 'date' ? todayZA() : undefined}
            inputMode={type === 'money' ? 'decimal' : undefined}
            maxLength={150}
            {...props}
          />
        )}
      </label>
    );
  }
  const count = (edit?.files.length ?? 0) + files.length;
  function caption(key: string, c: Claim) {
    switch (key) {
      case incident:
        return c.loss.trim() && c.date ? [c.loss, displayDate(c.date)].join(' · ') : '';
      case insurance:
        return [c.insurer, c.policy, c.reference].filter(Boolean).join(' · ');
      case description:
        return c.description.trim();
      case financial:
        return c.settlement
          ? 'Settlement ' + money(c.settlement)
          : c.amount
            ? 'Claim amount ' + money(c.amount)
            : c.excess
              ? 'Excess ' + money(c.excess)
              : '';
      case documents:
        return count ? count + ' file' + (count === 1 ? '' : 's') : '';
      case status:
        return c.status === 'Draft' ? '' : c.status;
    }
  }
  const headingContent = (
    <div className={css.header}>
      <h4 className={ui.heading} tabIndex={-1} ref={heading}>
        {title}
      </h4>
      {edit && !step && !readOnly && (
        <p>
          {edit.id
            ? 'Update the claim details and status.'
            : 'Start with the incident details. You can save a draft at any time.'}
        </p>
      )}
    </div>
  );
  const footer = (
    <div className={styles.assetUpdateFooterActions+" "+css.controls}>
      <button type="button" disabled={busy} className={styles.secondaryButton} onClick={goBack}>
        Back
      </button>
      {readOnly ? null : step ? (
        <button type="button" className={styles.primaryButton} onClick={goBack}>
          Done
        </button>
      ) : edit ? (
        <button
          type="button"
          disabled={busy || remove || conflict}
          className={styles.primaryButton}
          onClick={() => save('save')}
        >
          {busy ? 'Saving…' : edit.status === 'Draft' ? 'Save draft' : 'Save claim'}
        </button>
      ) : (
        history && (
          <button
            type="button"
            className={styles.primaryButton}
            disabled={busy}
            onClick={() => open({ ...blankClaim, id: '', files: [], insurer, policy })}
          >
            + Add claim
          </button>
        )
      )}
    </div>
  );
  return (
    <>
      {discard && <PaperworkDiscardDialog onKeep={() => setDiscard(false)} onDiscard={() => open()} />}
      {headerHost ? createPortal(headingContent, headerHost) : headingContent}
      <div className={ui.editor}>
        {error && <p role="alert">{error}</p>}
        {conflict && !error && (
          <p role="alert">Another edit was saved. Return to the list to reload the latest version.</p>
        )}
        {!history ? (
          source.failed ? (
            <button type="button" className={ui.textAction} onClick={source.reload}>
              Couldn’t load claims. Retry
            </button>
          ) : (
            <p role="status">Loading claims…</p>
          )
        ) : !edit ? (
          claims.length ? (
            <>
              <div className={css.summary}>
                {[
                  ['Total claims', summary.total],
                  ['Outstanding', summary.outstanding],
                  ['Settled', summary.settled],
                  ['Total paid out', money(summary.paid)],
                ].map(([label, value]) => (
                  <div key={label}>
                    {label}
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              {summary.total !== claims.length && <small>Drafts are excluded from totals.</small>}
              <WholeRowGrid className={css.list}>
                {claims.map((c) => {
                  const paid = c.status === 'Settled';
                  const amount = paid ? c.settlement : c.amount;
                  return (
                    <button key={c.id} type="button" className={css.row} onClick={() => open(c)}>
                      <AssetOptionIcon value="receipt" className={css.icon} />
                      <span>
                        <strong>{c.loss || 'Untitled draft'}</strong>
                        <small>{[displayDate(c.date), c.insurer].filter(Boolean).join(' · ')}</small>
                      </span>
                      <span>
                        <small>{paid ? 'Settlement' : 'Claim amount'}</small>
                        <strong>{amount ? money(amount) : 'Not recorded'}</strong>
                      </span>
                      <Badge value={c.status} />
                      <b aria-hidden="true">›</b>
                    </button>
                  );
                })}
              </WholeRowGrid>
            </>
          ) : (
            <div className={css.empty}>
              <svg
                className={css.document}
                viewBox="0 0 56 56"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M25 48H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4h23l11 11v9M32 4v12h12M15 22h16m-16 8h10m-10 8h6" />
                <circle cx="39" cy="39" r="13" fill="#a9e5bf" stroke="#16563e" />
                <path d="M39 32v7l5 3" stroke="#16563e" />
              </svg>
              <div>
                <strong>{history.confirmed ? 'No previous claims confirmed' : 'No claims recorded'}</strong>
                {history.confirmed ? (
                  <p>Confirmed on {displayDate(history.confirmed)}</p>
                ) : (
                  !readOnly && <p>If this asset has never had a claim, confirm it here.</p>
                )}
              </div>
              {!readOnly && (
                <button
                  className={css.confirm}
                  type="button"
                  disabled={busy}
                  onClick={() => save(history.confirmed ? 'clear' : 'confirm')}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d={history.confirmed ? 'M8 9h6a4 4 0 0 1 0 8h-2M11 6 8 9l3 3' : 'm7.5 12 3 3 6-6'} />
                  </svg>
                  {history.confirmed ? 'Undo confirmation' : 'Confirm no previous claims'}
                </button>
              )}
            </div>
          )
        ) : readOnly ? (
          <ClaimDetailsView claim={edit} url={url} />
        ) : !step ? (
          <>
            <WholeRowGrid className={css.grid}>
              {sections.map(([label, hint, icon]) => {
                const detail = caption(label, edit);
                return (
                  <button
                    key={label}
                    type="button"
                    className={css.tile}
                    disabled={busy}
                    data-complete={!!detail}
                    onClick={() => {
                      setStep(label);
                      setError('');
                      setRemove(false);
                    }}
                  >
                    <AssetOptionIcon value={icon} className={css.icon} />
                    <span>
                      <strong>{label}</strong>
                      {label === status && !detail ? <Badge value="Draft" /> : <small>{detail || hint}</small>}
                    </span>
                    {detail ? <AssetOptionIcon value="yes" /> : <b aria-hidden="true">›</b>}
                  </button>
                );
              })}
            </WholeRowGrid>
            <button type="button" disabled={busy} className={ui.textAction} onClick={() => setStep('Notes')}>
              {edit.notes ? 'Edit notes' : '+ Add notes'}
            </button>
            {edit.id && claims.find((c) => c.id === edit.id)?.status === 'Draft' && (
              <div>
                {remove ? 'Delete this draft and its attachments? ' : null}
                <button
                  type="button"
                  disabled={busy}
                  className={ui.textAction}
                  onClick={() => (remove ? save('remove') : setRemove(true))}
                >
                  {remove ? 'Yes, delete' : 'Delete draft'}
                </button>
                {remove && (
                  <button type="button" className={ui.textAction} onClick={() => setRemove(false)}>
                    Cancel
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className={css.fields}>
            {step === incident && (
              <>
                {field('date', 'Incident date', 'date')}
                {field('loss', 'Type of loss')}
                {field('location', 'Incident location')}
              </>
            )}
            {step === insurance && (
              <>
                {field('insurer', 'Insurer at the time of loss')}
                {field('policy', 'Policy number')}
                {field('reference', 'Claim reference')}
              </>
            )}
            {step === description && field('description', 'What happened?', 'textarea')}
            {step === 'Notes' && field('notes', 'Claim notes', 'textarea')}
            {step === financial && (
              <>
                {field('amount', 'Claim amount (R)', 'money')}
                {field('excess', 'Excess paid (R)', 'money')}
                {field('settlement', 'Settlement paid out (R)', 'money')}
              </>
            )}
            {step === status && (
              <>
                <p>Record the current status here. Saving won’t send anything to your insurer.</p>
                <div className={css.grid}>
                  {statuses.map((value) => (
                    <button
                      className={css.tile}
                      type="button"
                      key={value}
                      aria-pressed={edit.status === value}
                      data-complete={edit.status === value}
                      onClick={() => change({ status: value })}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </>
            )}
            {step === documents && (
              <>
                <label className={ui.field}>
                  <span>PDF, JPEG or PNG · Up to 10 MB per save</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => {
                      const next = files.concat(Array.from(e.target.files ?? []));
                      e.target.value = '';
                      if (
                        next.length > 10 ||
                        next.length + edit.files.length > 20 ||
                        next.reduce((n, f) => n + f.size, 0) > maxBytes
                      ) {
                        setError('Add up to 10 files totalling 10 MB per save, and 20 files per claim.');
                        return;
                      }
                      setFiles(next);
                      change({});
                    }}
                  />
                </label>
                {edit.files.map((f) => (
                  <div key={f.id} className={css.file}>
                    <a href={url + '?file=' + f.id} download={f.name}>
                      {f.name}
                    </a>
                    <button
                      type="button"
                      className={ui.textAction}
                      onClick={() => change({ files: edit.files.filter((item) => item.id !== f.id) })}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {files.map((f, i) => (
                  <div key={i} className={css.file}>
                    {f.name}
                    <button
                      type="button"
                      className={ui.textAction}
                      onClick={() => {
                        setFiles(files.filter((_, index) => index !== i));
                        change({});
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
      {footerHost ? createPortal(footer, footerHost) : footer}
    </>
  );
}

function ClaimDetailsView({ claim: c, url }: { claim: Claim; url: string }) {
  const details = [
    ['Type of loss', c.loss],
    ['Incident date', displayDate(c.date)],
    ['Location', c.location],
    ['Claim status', c.status],
    ['Insurer', c.insurer],
    ['Policy number', c.policy],
    ['Claim reference', c.reference],
    ['Claim amount', c.amount && money(c.amount)],
    ['Excess paid', c.excess && money(c.excess)],
    ['Settlement', c.settlement && money(c.settlement)],
    ['Description', c.description],
    ['Notes', c.notes],
  ];
  return (
    <dl className={css.details}>
      {details
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      {c.files.length > 0 && (
        <div>
          <dt>Photos & documents</dt>
          {c.files.map((file) => (
            <dd key={file.id}>
              <a href={url + '?file=' + file.id} download={file.name}>
                {file.name}
              </a>
            </dd>
          ))}
        </div>
      )}
    </dl>
  );
}
