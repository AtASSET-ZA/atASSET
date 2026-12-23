"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import SettingsDetailIcon from "../../components/SettingsDetailIcon";
import { createPortal } from "../../components/WebsitePortal";
import { useLeadDialog } from "../../components/leads/useLeadDialog";
import styles from "./page.module.css";
import notificationStyles from "./notifications/page.module.css";

type Props = {
  enabled: boolean;
  owner: boolean;
  onClose: () => void;
  onSaved: (enabled: boolean) => void;
};

export default function DiscoverySettingsModal(props: Props) {
  return createPortal(<SettingsPanel {...props} />, document.body);
}

function SettingsPanel({ enabled: initial, owner, onClose, onSaved }: Props) {
  const [enabled, setEnabled] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const panel = useLeadDialog(onClose, saving);
  const back = useRef<HTMLButtonElement>(null);
  const close = () => { if (!saving) onClose(); };

  useEffect(() => {
    if (confirming) back.current?.focus({ preventScroll: true });
  }, [confirming]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || enabled === initial) return;
    if (!enabled && !confirming) {
      setConfirming(true);
      return;
    }
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/asset-discovery/participation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Failed to save Discovery settings.");
      onSaved(enabled);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to save Discovery settings.");
      setSaving(false);
    }
  }

  return (
    <div
      className={`${styles.modalBackdrop} ${styles.discoveryBackdrop}`} data-website-overlay data-page-scroll-lock
      onClick={close}
    >
      <section
        ref={panel}
        className={`${styles.modalCard} ${styles.accountActionModalCard} ${styles.accountScrollableModalCard} ${styles.discoveryModalCard} ${styles.notificationModalCard} ${styles.polishedSettingsModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="discovery-participation-modal-title"
        aria-describedby={confirming ? "discovery-off-warning" : undefined}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.modalHeader}>
          <h2 id="discovery-participation-modal-title">{confirming ? "Turn off Discovery?" : "Discovery settings"}</h2>
          <button
            type="button"
            className={styles.modalCloseButton}
            onClick={close}
            disabled={saving}
            aria-label="Close Discovery settings"
            data-modal-close="true"
          >
            ×
          </button>
        </div>

        <form className={notificationStyles.form} aria-busy={saving} onSubmit={submit}>
          <div className={styles.discoveryOptions}>
            {error && <div role="alert" className={`${styles.modalInlineNotice} ${styles.modalInlineNoticeError}`}>{error}</div>}
            {confirming ? (
              <div className={styles.discoveryCopy} id="discovery-off-warning">
                <strong>Your assets will be hidden from Discovery.</strong>
                <small>Pending enquiries will close and existing Discovery approvals will end. Turning Discovery back on won’t restore them.</small>
                {owner && <small>You’ll also lose access to other owners’ assets until you turn Discovery back on.</small>}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.discoverySwitch}
                  role="switch"
                  aria-checked={enabled}
                  aria-labelledby="discovery-participation-label"
                  aria-describedby="discovery-participation-description"
                  disabled={saving}
                  onClick={() => { setEnabled(!enabled); setError(""); }}
                >
                  <span className={styles.discoveryCopy}>
                    <strong id="discovery-participation-label">Show my assets in Discovery</strong>
                    <small id="discovery-participation-description">Only assets marked visible in Manage my assets will appear.</small>
                  </span>
                  <span
                    className={enabled ? notificationStyles.on : notificationStyles.off}
                    aria-hidden="true"
                  >
                    {enabled ? "On" : "Off"}
                  </span>
                </button>

                <div className={styles.discoveryInfoRow}>
                  <SettingsDetailIcon name="lock" />
                  <div className={styles.discoveryCopy}>
                    <strong>Photos and contact details</strong>
                    <small>Only people whose enquiries you approve can see them.</small>
                  </div>
                </div>
                <div className={styles.discoveryInfoRow}>
                  <SettingsDetailIcon name="eyeOff" />
                  <div className={styles.discoveryCopy}>
                    <strong>When you turn Discovery off</strong>
                    <small>Your assets leave Discovery and existing Discovery approvals end.</small>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className={styles.discoveryActions}>
            <button type="button" className={styles.ghostButton} ref={back}
              onClick={confirming ? () => { setConfirming(false); setError(""); } : close} disabled={saving}>
              {confirming ? "Back" : "Cancel"}
            </button>
            <button type="submit" className={confirming ? styles.dangerButton : styles.primaryButton}
              disabled={saving || enabled === initial}>
              {saving ? "Saving..." : confirming ? "Turn off Discovery" : "Save changes"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
