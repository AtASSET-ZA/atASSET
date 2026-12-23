"use client";

import { useRef, useState } from "react";
import styles from "./page.module.css";

export function useDiscoveryPins(tab: "assets" | "adverts", reload: (pinned: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refreshing = useRef(false);

  async function save(id: string, pinned: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/asset-discovery/pins", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tab, id, pinned }),
      });
      if (!response.ok || !(await response.json()).ok) throw new Error();
      refreshing.current = true;
      reload(pinned);
    } catch {
      setError("Couldn’t update your pin. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, save, refreshing };
}

export function DiscoveryPin({ pins, item, title }: {
  pins: ReturnType<typeof useDiscoveryPins>;
  item: { id: string; pinned?: boolean };
  title: string;
}) {
  if (item.pinned === undefined) return null;
  const action = item.pinned ? "Unpin" : "Pin";
  return (
    <button type="button" className={styles.pinButton} title={action}
      aria-label={`${action} ${title}`} aria-pressed={item.pinned}
      disabled={pins.busy} onClick={() => void pins.save(item.id, !item.pinned)}>
      <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g transform="rotate(42 12 12)">
          <path fill={item.pinned ? "currentColor" : "none"} d="M6 3h12v2l-2 1v5l3 3v2H5v-2l3-3V6L6 5Z" />
          <path d="M12 16v6" />
        </g>
      </svg>
    </button>
  );
}
