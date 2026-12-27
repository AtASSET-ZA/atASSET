"use client";

import { useEffect, useState } from "react";
import dialog from "./MaintenanceDialog.module.css";
import WholeRowGrid from "./WholeRowGrid";
import tone from "./AssetChoiceTone.module.css";
import manager from "../app/maintenance/ScheduleManager.module.css";
import maintenance from "../app/maintenance/page.module.css";
import styles from "./ScopedPin.module.css";

function generatePin() {
  const sample = new Uint32Array(1);
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= 4294000000);
  return String(sample[0] % 1000000).padStart(6, "0");
}

export function PinIcon() {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <rect x="4" y="10" width="16" height="12" rx="3" />
      <path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v3" />
    </svg>
  );
}

export function TemporaryPinChoice({
  maintenanceType, pin, choose, external,
}: {
  maintenanceType: "service" | "checkup" | "repair";
  external?:boolean;
  pin?: string;
  choose: (value: string) => void;
}) {
  return (
    <div className={manager.manager}>
      <strong id="schedule-choice-question">{external?'What can the workshop do?':'Add a temporary PIN?'}</strong>
      <small>Give someone access to this {maintenanceType} without sharing your general or asset PIN.</small>
      <WholeRowGrid className={`${maintenance.maintenanceChoiceGrid} ${maintenance.maintenanceOptions}`}
        role="group" aria-labelledby="schedule-choice-question">
        <button type="button" className={`${maintenance.maintenanceChoiceCard} ${tone.card}`}
          data-tone="blue" onClick={() => choose(pin || generatePin())}>
          <span className={`${maintenance.maintenanceChoiceIcon} ${tone.icon}`}><PinIcon /></span>
          <strong>{external?'Allow completion':'Yes, add a PIN'}</strong>
          <small>Create a PIN for this {maintenanceType} only.</small>
        </button>
        <button type="button" className={`${maintenance.maintenanceChoiceCard} ${tone.card}`}
          data-tone="green" onClick={() => choose("")}>
          <span className={`${maintenance.maintenanceChoiceIcon} ${tone.icon}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12h16m-7-7 7 7-7 7"/>
            </svg>
          </span>
          <strong>{external?'Reminder only':'No, continue'}</strong>
          <small>Keep existing access unchanged.</small>
        </button>
      </WholeRowGrid>
    </div>
  );
}

export function TemporaryPinStep({
  maintenanceType, pin, change,
}: {
  maintenanceType: "service" | "checkup" | "repair";
  pin: string;
  change: (pin: string) => void;
}) {
  return (
    <div className={manager.manager}>
      <strong>Your temporary PIN</strong>
      <small>This PIN works only for this {maintenanceType} and expires when it’s completed.</small>
      <PinPreview pin={pin} change={change} />
    </div>
  );
}

function PinPreview({pin, change, busy = false}: {
  pin: string;
  change: (pin: string) => void;
  busy?: boolean;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (copy !== "copied") return;
    const timer = window.setTimeout(() => setCopy("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  async function copyPin() {
    try {
      await navigator.clipboard.writeText(pin);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <>
      <output aria-label="Temporary PIN" className={styles.digits}>
        {Array.from(pin, (digit, i) => <span key={i}>{digit}</span>)}
      </output>
      <div className={styles.actions}>
        <button type="button" disabled={busy} className={tone.card} data-tone="blue" onClick={copyPin}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>
          </svg>
          <span aria-live="polite">{copy === "copied" ? "Copied" : "Copy PIN"}</span>
        </button>
        <button type="button" disabled={busy} className={tone.card} data-tone="amber" onClick={() => {
          let next = generatePin();
          while (next === pin) next = generatePin();
          change(next);
        }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 10a9 9 0 0 1 16-3l2 2m0-6v6h-6M21 14a9 9 0 0 1-16 3l-2-2m0 6v-6h6"/>
          </svg>
          Generate new PIN
        </button>
      </div>
      <small className={styles.share} role="status">{copy === "failed"
        ? "Couldn’t copy automatically. Write down the six digits and share them separately."
        : "This PIN will be included in maintenance emails so the recipient can delegate the work."}</small>
    </>
  );
}

type Info = { active: boolean; path?: string };
export function PinSettings({
  kind,
  id,
  back,
}: {
  kind: "asset" | "job";
  id: string;
  back: () => void;
}) {
  const url = "/api/access-pins?kind=" + kind + "&id=" + encodeURIComponent(id);
  const [info, setInfo] = useState<Info>();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [removing, setRemoving] = useState(false);
  const job = kind === "job";
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setInfo(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("PIN settings unavailable.");
      });
    return () => controller.abort();
  }, [url]);
  async function save(value: string | null) {
    setBusy(true);
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: value }),
      });
      if (!r.ok) throw Error();
      setInfo(await r.json());
      setMessage(value ? "PIN saved." : job ? "Job link revoked. Any temporary PIN was removed." : "PIN removed.");
      setPin("");
      setConfirm("");
      setRemoving(false);
    } catch {
      setMessage("Could not update this PIN. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function goBack() {
    setMessage("");
    if (removing) setRemoving(false);
    else if (job && pin) setPin("");
    else back();
  }

  async function copyLink(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, location.origin).href);
      setMessage("Job link copied.");
    } catch {
      setMessage("Could not copy the link.");
    }
  }

  return (
    <div className={job ? styles.job : styles.panel}>
      <strong>
        {job ? "Temporary PIN" : "Asset PIN"}
        {info?.active ? " · Active" : ""}
      </strong>
      <p>{job
        ? "Share the PIN separately from the job link."
        : "Use 4 to 8 digits for this asset. The general PIN still works."}</p>
      {info && !removing && (
        <>
          {job ? (
            <>
              {pin ? (
                <PinPreview key={pin} pin={pin} busy={busy} change={next => {
                  setMessage("");
                  setPin(next);
                }} />
              ) : (
                <div className={`${maintenance.maintenanceChoiceGrid} ${maintenance.maintenanceOptions} ${styles.jobChoices}`}>
                  {info.path && (
                    <button type="button" className={`${maintenance.maintenanceChoiceCard} ${tone.card}`}
                      data-tone="blue" onClick={() => void copyLink(info.path!)}>
                      <span className={`${maintenance.maintenanceChoiceIcon} ${tone.icon}`}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.8M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.8-1.8"/>
                        </svg>
                      </span>
                      <strong>Copy job link</strong>
                      <small>Share the current link for this job.</small>
                    </button>
                  )}
                  <button type="button" className={`${maintenance.maintenanceChoiceCard} ${tone.card}`}
                    data-tone="green" onClick={() => {
                      setMessage("");
                      setPin(generatePin());
                    }}>
                    <span className={`${maintenance.maintenanceChoiceIcon} ${tone.icon}`}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                        <circle cx="16" cy="8" r="6"/><circle cx="17" cy="7" r="1"/>
                        <path d="M11 11l-9 9v2h4v-3h3v-3l4-3"/>
                      </svg>
                    </span>
                    <strong>Generate new PIN</strong>
                    <small>Review the new PIN before saving.</small>
                  </button>
                </div>
              )}
              {(info.active || info.path) && (
                <p className={styles.warning}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 4h.01"/>
                  </svg>
                  {info.active ? "Saving a new PIN disables the old PIN and job link." : "Saving a PIN disables the current job link."}
                </p>
              )}
            </>
          ) : (
            <div>
              {[pin, confirm].map((v, i) => (
                <label key={i}>
                  {i ? "Confirm PIN" : "New PIN"}
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={8}
                    value={v}
                    onChange={(e) => {
                      setMessage("");
                      (i ? setConfirm : setPin)(
                        e.target.value.replace(/\D/g, ""),
                      );
                    }}
                  />
                </label>
              ))}
            </div>
          )}
          {!job && confirm && pin !== confirm && <p>PINs must match.</p>}
        </>
      )}
      {removing && <p>{job ? "Revoke this link and its QR code? Any temporary PIN will also be removed." : "Remove this PIN now?"}</p>}
      {message && <p role="status">{message}</p>}
      <div className={styles.footer}>
        <button
          type="button"
          disabled={busy}
          className={job ? dialog.cancelAction : undefined}
          onClick={goBack}
        >
          Back
        </button>
        {(!job || !pin) && (info?.active || (job && info?.path)) && (
          <button
            className={job ? `${dialog.cancelAction} ${styles.remove}` : styles.remove}
            type="button"
            disabled={busy}
            onClick={() => {
              setMessage("");
              if (removing) void save(null);
              else setRemoving(true);
            }}
          >
            {removing ? "Confirm removal" : job ? (info.active ? "Remove PIN and revoke link" : "Revoke link") : "Remove PIN"}
          </button>
        )}
        {info && !removing && (!job || pin) && (
          <button
            data-save-pin={job || undefined}
            className={job ? dialog.primaryAction : styles.save}
            type="button"
            disabled={busy || pin.length < 4 || (!job && pin !== confirm)}
            onClick={() => void save(pin)}
          >
            Save PIN
          </button>
        )}
      </div>
    </div>
  );
}
