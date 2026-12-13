"use client";
import { useEffect, useRef, useState } from "react";
import { discoveryTitle, knownDetail } from "../../lib/discovery-display";
import {
  interests,
  type Interest,
  type ListingChange,
} from "../../lib/discovery-listing";
import type {
  AssetDiscoveryNotification,
  ownDiscoveryAssets,
  SafeAssetSummary,
} from "../../lib/asset-discovery";
import s from "./manage.module.css";

type Asset = Awaited<ReturnType<typeof ownDiscoveryAssets>>[number];
type Data = {
  assets: Asset[];
  participationEnabled: boolean;
  enquiries: AssetDiscoveryNotification[];
};
const endpoint = "/api/asset-discovery/manage";
const title = (a: SafeAssetSummary) => discoveryTitle(a.brand, a.model, a.type);
const meta = (a: SafeAssetSummary) =>
  [a.year, a.usage, a.condition, a.province]
    .map(knownDetail)
    .filter(Boolean)
    .join(" • ");
type Panel =
  | { kind: "settings"; asset: Asset }
  | { kind: "visibility"; ids: string[]; visible: boolean }
  | { kind: "enable" }
  | { kind: "inbox" };

async function request(url: string, body?: unknown) {
  const response = await fetch(url, {
    cache: "no-store",
    ...(body
      ? {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

export function InterestTags({ values }: { values?: string[] }) {
  return values?.length ? (
    <span className={s.tags} aria-label="Open to">
      {values.map((v) => (
        <span key={v}>{v}</span>
      ))}
    </span>
  ) : null;
}

function Switch({
  checked,
  onClick,
  label,
  disabled = false,
}: {
  checked: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      className={s.toggle}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <span />
      {checked ? "Visible" : "Hidden"}
    </button>
  );
}

export default function ManageAssets() {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>();
  const [draft, setDraft] = useState<Interest[]>([]);
  const [visible, setVisible] = useState(false);
  const [preview, setPreview] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    request(endpoint)
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setError("Could not load your assets.");
      });
    return () => {
      active = false;
    };
  }, [version]);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  function close() {
    setPanel(undefined);
    setError("");
  }
  async function save(url: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await request(url, body);
      setIds([]);
      setPanel(undefined);
      setData(undefined);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function change(body: ListingChange) {
    return save(endpoint, body);
  }
  if (!data)
    return (
      <p role="status">
        {error || "Loading your assets…"}{" "}
        {error && (
          <button
            onClick={() => {
              setError("");
              setVersion((v) => v + 1);
            }}
          >
            Retry
          </button>
        )}
      </p>
    );
  const { assets, participationEnabled: enabled, enquiries } = data;
  const shown = (a: Asset) => enabled && a.visible;
  const count = assets.filter(shown).length;
  const rows = assets.filter(
    (a) =>
      (!filter || shown(a) === (filter === "visible")) &&
      [title(a), a.type, meta(a), ...a.interests]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function toggle(ids: string[], visible: boolean) {
    if (!enabled && visible) {
      setPanel({ kind: "enable" });
      return;
    }
    setPanel({ kind: "visibility", ids, visible });
  }
  function filterBy(value: string) {
    setFilter(value);
    setIds([]);
  }
  const selected = panel?.kind === "settings" ? panel.asset : undefined;
  return (
    <div className={s.manage}>
      <div className={s.metrics}>
        <button onClick={() => filterBy(filter === "visible" ? "" : "visible")}>
          Visible in Discovery <strong>{count}</strong>
        </button>
        <button onClick={() => filterBy(filter === "hidden" ? "" : "hidden")}>
          Hidden from Discovery <strong>{assets.length - count}</strong>
        </button>
        <button onClick={() => setPanel({ kind: "inbox" })}>
          Enquiries <strong>{enquiries.length} ›</strong>
        </button>
      </div>
      {!enabled && (
        <div className={s.pause}>
          Discovery is off. Your listings are hidden.
          <button
            className={s.action}
            onClick={() => setPanel({ kind: "enable" })}
          >
            Turn on Discovery
          </button>
        </div>
      )}
      <div className={s.tools}>
        <label>
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="10" cy="10" r="7" />
            <path d="M15 15l6 6" />
          </svg>
          <input
            type="search"
            aria-label="Search my assets"
            placeholder="Search my assets"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIds([]);
            }}
          />
        </label>
        <select
          aria-label="Discovery visibility"
          value={filter}
          onChange={(e) => filterBy(e.target.value)}
        >
          <option value="">All visibility</option>
          <option value="visible">Visible</option>
          <option value="hidden">Hidden</option>
        </select>
        <select
          aria-label="Bulk actions"
          value=""
          disabled={!ids.length}
          onChange={(e) => toggle(ids, e.target.value === "show")}
        >
          <option value="" disabled>
            Bulk actions
          </option>
          <option value="show">Show in Discovery</option>
          <option value="hide">Hide from Discovery</option>
        </select>
      </div>
      <div className={s.head}>
        <label>
          <input
            type="checkbox"
            disabled={!rows.length}
            checked={!!rows.length && ids.length === rows.length}
            ref={(el) => {
              if (el)
                el.indeterminate = ids.length > 0 && ids.length < rows.length;
            }}
            onChange={(e) =>
              setIds(e.target.checked ? rows.map((a) => a.id) : [])
            }
          />
          Select all {ids.length > 0 && `(${ids.length})`}
        </label>
        <span>Open to</span>
        <span>Discovery visibility</span>
      </div>
      {!rows.length && (
        <p>
          {assets.length
            ? "No assets match your filters."
            : "No eligible machinery or equipment in your Asset Register."}
        </p>
      )}
      {rows.map((a) => (
        <article key={a.id} className={s.row}>
          <label>
            <input
              type="checkbox"
              aria-label={"Select " + title(a)}
              checked={ids.includes(a.id)}
              onChange={(e) =>
                setIds(
                  e.target.checked
                    ? [...ids, a.id]
                    : ids.filter((id) => id !== a.id),
                )
              }
            />
            <span>
              <strong>{title(a)}</strong>
              <small>{meta(a)}</small>
            </span>
          </label>
          <div>
            {shown(a) && a.interests.length ? (
              <InterestTags values={a.interests} />
            ) : (
              "—"
            )}
          </div>
          <Switch
            label={"Discovery visibility for " + title(a)}
            checked={shown(a)}
            onClick={() => toggle([a.id], !shown(a))}
          />
          <button
            className={s.action}
            aria-label={"Settings for " + title(a)}
            onClick={() => {
              setDraft(a.interests);
              setVisible(a.visible);
              setPreview(a.publicPreview);
              setPanel({ kind: "settings", asset: a });
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="19"
              height="19"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
              aria-hidden
            >
              <path d="M2 6h10m6 0h4M2 18h4m6 0h10" />
              <circle cx="15" cy="6" r="3" />
              <circle cx="9" cy="18" r="3" />
            </svg>
            Settings
          </button>
        </article>
      ))}
      <dialog
        ref={dialog}
        className={s.modal}
        aria-labelledby="manage-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        <div className={s.modalHeader}>
          <h2 id="manage-title">
            {selected
              ? title(selected)
              : panel?.kind === "inbox"
                ? "Enquiries"
                : panel?.kind === "enable"
                  ? "Turn on Discovery?"
                  : panel?.kind === "visibility" && panel.visible
                    ? "Show in Discovery?"
                    : "Hide from Discovery?"}
          </h2>
          <button
            type="button"
            data-modal-close="true"
            aria-label="Close Discovery dialog"
            disabled={busy}
            onClick={close}
          >
            ×
          </button>
        </div>
        <fieldset disabled={busy}>
          {selected && (
            <>
              <p>{meta(selected)}</p>
              {enabled || selected.visible ? (
                <Switch
                  label="Show in Discovery"
                  checked={visible}
                  onClick={() => setVisible(!visible)}
                />
              ) : (
                <p>
                  Discovery is off. These settings apply when you turn it on.
                </p>
              )}
              <h3>Open to</h3>
              <div className={s.choices}>
                {interests.map((v) => (
                  <label key={v}>
                    <input
                      type="checkbox"
                      checked={draft.includes(v)}
                      onChange={(e) =>
                        setDraft(
                          e.target.checked
                            ? [...draft, v]
                            : draft.filter((t) => t !== v),
                        )
                      }
                    />
                    {v}
                  </label>
                ))}
              </div>
              <p>
                These labels tell people what you welcome. They do not create an
                advert or limit access requests.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={preview}
                  onChange={(e) => setPreview(e.target.checked)}
                />
                Allow public preview
              </label>
              <p>
                {preview
                  ? "Visitors can see basic details and your province."
                  : "Only signed-in Discovery users can find this asset."}{" "}
                Photos and contact details require approval in Discovery.
              </p>
              {selected.visible && !visible && (
                <p>
                  Hiding closes pending requests and ends Discovery approvals.
                </p>
              )}
            </>
          )}
          {panel?.kind === "enable" && (
            <p>
              {assets.filter((a) => a.visible).length} assets marked visible
              will appear. New assets start hidden.
            </p>
          )}
          {panel?.kind === "visibility" && (
            <p>
              {panel.ids.length === 1
                ? title(assets.find((a) => a.id === panel.ids[0])!)
                : panel.ids.length + " assets"}
              .{" "}
              {panel.visible
                ? "Visitors can see assets with public preview enabled. Other listings are for signed-in users."
                : "Pending requests and Discovery approvals will end."}{" "}
              Adverts stay unchanged.
            </p>
          )}
          {panel?.kind === "inbox" && (
            <>
              {!enquiries.length ? (
                <p>No pending enquiries.</p>
              ) : (
                <p>
                  Approving shares contact details and asset photos for three
                  months. Declining closes all pending requests for that asset
                  for 90 days.
                </p>
              )}
              {enquiries.map((e) => (
                <section key={e.id}>
                  <strong>{title(e.asset)}</strong>
                  <p>
                    {e.requesterAccountType === "owner" ? "Owner" : "Business"}{" "}
                    · {new Date(e.createdAtIso).toLocaleDateString("en-ZA")}
                  </p>
                  <footer>
                    {["Decline", "Approve"].map((action) => (
                      <button
                        className={action === "Approve" ? s.primary : s.action}
                        key={action}
                        onClick={() =>
                          save("/api/asset-discovery/enquiries/" + e.id, {
                            decision: action === "Approve" ? "approve" : "deny",
                          })
                        }
                      >
                        {action}
                      </button>
                    ))}
                  </footer>
                </section>
              ))}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <footer>
            <button className={s.action} onClick={close}>
              {panel?.kind === "inbox" ? "Close" : "Cancel"}
            </button>
            {selected && (
              <button
                className={s.primary}
                onClick={() =>
                  change({
                    ids: [selected.id],
                    visible: enabled || !visible ? visible : undefined,
                    interests: draft,
                    publicPreview: preview,
                  })
                }
              >
                Save
              </button>
            )}
            {panel?.kind === "visibility" && (
              <button
                className={s.primary}
                onClick={() =>
                  change({ ids: panel.ids, visible: panel.visible })
                }
              >
                {panel.visible ? "Show" : "Hide"}
              </button>
            )}
            {panel?.kind === "enable" && (
              <button
                className={s.primary}
                onClick={() =>
                  save("/api/asset-discovery/participation", { enabled: true })
                }
              >
                Turn on
              </button>
            )}
          </footer>
        </fieldset>
      </dialog>
    </div>
  );
}
