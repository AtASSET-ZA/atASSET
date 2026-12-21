"use client";

import { useEffect, useState } from "react";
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

export function TemporaryPinStep({
  pin,
  change,
}: {
  pin?: string;
  change: (pin: string) => void;
}) {
  return (
    <div className={styles.panel}>
      <strong>Temporary PIN (optional)</strong>
      <p>
        Give someone access to this job only. The PIN expires when the job ends.
      </p>
      {pin ? (
        <>
          <output>{pin}</output>
          <p>
            Save this PIN now and share it separately. You can replace it in
            Manage.
          </p>
          <div>
            <button type="button" onClick={() => change(generatePin())}>
              Generate another
            </button>
            <button type="button" onClick={() => change("")}>
              Remove PIN
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => change(generatePin())}>
          <PinIcon />
          Generate temporary PIN
        </button>
      )}
    </div>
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
      setMessage(value ? "PIN saved." : "PIN removed.");
      setPin("");
      setConfirm("");
      setRemoving(false);
    } catch {
      setMessage("Could not update this PIN. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.panel}>
      <strong>
        {job ? "Temporary PIN" : "Asset PIN"}
        {info?.active ? " · Active" : ""}
      </strong>
      <p>
        {job
          ? "Only for this job. Share the PIN separately from the link. Replacing it disables the old PIN and job link."
          : "Use 4 to 8 digits for this asset. The general PIN still works."}
      </p>
      {info && !removing && (
        <>
          {job ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMessage("");
                  setPin(generatePin());
                }}
              >
                {info.active ? "Generate replacement" : "Generate PIN"}
              </button>
              {pin && (
                <>
                  <output>{pin}</output>
                  <p>Note this PIN before saving. It won’t be shown again.</p>
                </>
              )}
              {info.path && !pin && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        new URL(info.path!, location.origin).href,
                      );
                      setMessage("Job link copied.");
                    } catch {
                      setMessage("Could not copy the link.");
                    }
                  }}
                >
                  Copy job link
                </button>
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
      {removing && <p>Remove this PIN now?</p>}
      {message && <p role="status">{message}</p>}
      <div>
        <button
          type="button"
          disabled={busy}
          onClick={removing ? () => setRemoving(false) : back}
        >
          Back
        </button>
        {info?.active && (
          <button
            className={styles.remove}
            type="button"
            disabled={busy}
            onClick={() => (removing ? void save(null) : setRemoving(true))}
          >
            {removing ? "Confirm removal" : "Remove PIN"}
          </button>
        )}
        {info && !removing && (
          <button
            className={styles.save}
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
