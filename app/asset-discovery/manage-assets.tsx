"use client";
import { SearchRecovery } from "./search-recovery";
import { relevance, tokens, type TypeAliases } from "../../lib/discovery-query";
import { useDiscoveryReturn } from "./use-discovery-return";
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
import ShareModalCloseButton from "../../components/asset-register/ShareModalCloseButton";
import DiscoveryEnquiry from "../../components/DiscoveryEnquiry";
import enquiryStyles from "../../components/DiscoveryEnquiry.module.css";
import DiscoverySettingsModal from "../account/discovery-settings-modal";
import FriendlySelect from "../account/friendly-select";
import assetStyles from "../asset-register/page.module.css";
import leadStyles from "../leads/page.module.css";
import s from "./manage.module.css";

type Asset = Awaited<ReturnType<typeof ownDiscoveryAssets>>[number];
type Data = {
  assets: Asset[];
  aliases?: TypeAliases;
  participationEnabled: boolean;
  owner: boolean;
  enquiries: AssetDiscoveryNotification[];
};
const endpoint = "/api/asset-discovery/manage";
const title = (a: SafeAssetSummary) => discoveryTitle(a.brand, a.model, a.type);
const meta = (a: SafeAssetSummary) =>
  [a.year, a.usage, a.condition, a.province]
    .map(knownDetail)
    .filter(Boolean)
    .join(" • ");
type Setting = Interest | "visible" | "publicPreview";
type Settings = Partial<Record<Setting, boolean>>;

function commonSettings(assets: Asset[]): Settings {
  const common = (read: (asset: Asset) => boolean) => {
    const first = read(assets[0]);
    return assets.every(asset => read(asset) === first) ? first : undefined;
  };
  const values: Settings = {
    visible: common(asset => asset.visible),
    publicPreview: common(asset => !!asset.publicPreview),
  };
  for (const option of interests)
    values[option] = common(asset => asset.interests.includes(option));
  return values;
}

type Panel =
  | { kind: "settings"; assets: Asset[]; initial: Settings; bulk: boolean }
  | { kind: "visibility"; ids: string[]; visible: boolean }
  | { kind: "enable" }
  | { kind: "inbox"; checking?: boolean };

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

function SettingsIcon() {
  return (
    <svg
      width="20" height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.09a2 2 0 0 1 1 1.74v.5a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Switch({
  checked,
  onClick,
  label,
  disabled = false,
  detail,
}: {
  checked: boolean | undefined;
  onClick: () => void;
  label: string;
  disabled?: boolean;
  detail?: "eye" | "globe";
}) {
  return (
    <button
      className={s.toggle}
      type="button"
      role={checked === undefined ? "checkbox" : "switch"}
      aria-checked={checked ?? "mixed"}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {detail && (
        <>
          <svg
            width="25"
            height="25"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {detail === "eye" ? (
              <>
                <path d="M1.5 12C6 2 18 2 22.5 12C18 22 6 22 1.5 12Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            ) : (
              <>
                <circle cx="12" cy="12" r="10" />
                <ellipse cx="12" cy="12" rx="4" ry="10" />
                <path d="M3 8h18M3 16h18M2 12h20" />
              </>
            )}
          </svg>
          <strong>
            {label}
            {detail === "globe" && (
              <small>
                {disabled
                  ? "Show in Discovery first."
                  : "Visitors can see basic details and your province."}
              </small>
            )}
          </strong>
        </>
      )}
      <span />
      {!detail && (checked ? "Visible" : "Hidden")}
    </button>
  );
}

export default function ManageAssets({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [edits, setEdits] = useState<Settings>({});
  const dialog = useRef<HTMLDialogElement>(null);
  const openInbox = useRef(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("enquiries") === "1") {
      openInbox.current = true;
      url.searchParams.delete("enquiries");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  useDiscoveryReturn("manage", { query, filter }, saved => {
    setQuery(saved.query);
    setFilter(saved.filter);
  }, !data);
  // Recheck the owner-scoped queue on open. Keep the displayed request stable
  // during review so an incoming request cannot change the decision target.
  const [inboxVersion, refreshInbox] = useState(0);
  const loaded = Boolean(data);
  useEffect(() => {
    const refresh = () => refreshInbox(v => v + 1);
    window.addEventListener("discovery-inbox-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("discovery-inbox-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const reviewing = panel?.kind === "inbox";
  const checking = reviewing && panel.checking;
  useEffect(() => {
    if (!loaded || (reviewing && !checking) || (!checking && !inboxVersion)) return;
    let active = true;
    request(endpoint + "?inbox=1").then(({ enquiries }) => {
      if (!active) return;
      setData(current => current && { ...current, enquiries });
      if (checking) setPanel({ kind: "inbox" });
    }).catch(() => {
      if (active && checking) setError("Could not refresh enquiries. Close and try again.");
    });
    return () => { active = false; };
  }, [inboxVersion, loaded, reviewing, checking]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setVersion(v => v + 1);
    window.addEventListener("discovery-enquiry-reviewed", refresh);
    return () => window.removeEventListener("discovery-enquiry-reviewed", refresh);
  }, []);
  useEffect(() => {
    let active = true;
    request(endpoint)
      .then((result) => {
        if (active) {
          setData(result);
          if (openInbox.current && result.enquiries.length) setPanel({kind:"inbox"});
          openInbox.current = false;
        }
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
      window.dispatchEvent(new Event("aim4price-notifications-updated"));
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
      <p className={s.message} role="status">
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
  const missing = (a: Asset) => shown(a) && !a.interests.length;
  const terms = tokens(query, data.aliases ?? {});
  const rows = assets
    .filter(a => filter === "missing" ? missing(a) : !filter || shown(a) === (filter === "visible"))
    .map(a => ({a, score: relevance(terms,a.type,a.model,
      [title(a),a.type,a.brand,a.model,a.year,a.usage,a.condition,a.province,...a.interests])}))
    .filter(row => row.score >= 0)
    .sort((a,b) => b.score-a.score)
    .map(row => row.a);
  const incomplete = rows.filter(missing);
  function toggle(ids: string[], visible: boolean) {
    if (!enabled && visible) {
      setPanel({ kind: "enable" });
      return;
    }
    setPanel({ kind: "visibility", ids, visible });
  }
  function openSettings(selection: Asset[], bulk = false) {
    if (!selection.length) return;
    setEdits({});
    setPanel({ kind: "settings", assets: selection, initial: commonSettings(selection), bulk });
  }
  function filterBy(value: string) {
    setFilter(value);
    setIds([]);
  }
  const settings = panel?.kind === "settings" ? panel : undefined;
  const selected = settings && !settings.bulk ? settings.assets[0] : undefined;
  const current = { ...settings?.initial, ...edits };
  // A third click on a mixed field restores its original per-asset values.
  function cycle(key: Setting) {
    if (!settings) return;
    const initial = settings.initial[key];
    const next = current[key] === false && initial === undefined ? undefined : !current[key];
    const updated = { ...edits };
    if (next === initial) delete updated[key];
    else updated[key] = next;
    if (key === "visible" && next !== true) delete updated.publicPreview;
    setEdits(updated);
  }
  function saveSettings() {
    if (!settings) return;
    const { visible, publicPreview, ...options } = edits;
    return change({
      ids: settings.assets.map(asset => asset.id),
      visible,
      publicPreview,
      interestChanges: Object.keys(options).length ? options : undefined,
    });
  }
  const cards = [
    {
      label: "Visible in Discovery",
      value: count,
      caption: "Others can find these assets.",
      tone: leadStyles.leadOwnerSummaryCardNew,
      pressed: filter === "visible",
      onClick: () => filterBy(filter === "visible" ? "" : "visible"),
    },
    {
      label: "Hidden from Discovery",
      value: assets.length - count,
      caption: "Hidden from Discovery searches.",
      tone: leadStyles.leadOwnerSummaryCardOpen,
      pressed: filter === "hidden",
      onClick: () => filterBy(filter === "hidden" ? "" : "hidden"),
    },
    {
      label: "Enquiries",
      value: enquiries.length,
      caption: enquiries.length ? "Review pending enquiries." : "No enquiries awaiting review.",
      tone: leadStyles.leadOwnerSummaryCardDone,
      onClick: () => { setError(""); setPanel({ kind: "inbox", checking: true }); },
    },
  ];
  return (
    <div className={s.manage}>
      <section aria-label="Discovery visibility and enquiries"
        className={compact ? s.metrics : `${assetStyles.summaryRow} ${assetStyles.heroSummaryRow} ${leadStyles.leadSummaryRow} ${s.cards}`}>
        {cards.map(card => (
          <button type="button" key={card.label} aria-pressed={card.pressed} onClick={card.onClick}
            className={compact ? undefined : `${assetStyles.summaryTile} ${assetStyles.metricSummaryTile} ${assetStyles.heroSummaryTile} ${leadStyles.leadOwnerSummaryCard} ${card.tone}`}>
            {compact ? <>{card.label} <strong>{card.value}</strong></> : <>
              <span className={assetStyles.heroSummaryHead}>
                <span className={`${assetStyles.heroSummaryTitle} ${leadStyles.leadOwnerSummaryText}`}>{card.label}</span>
              </span>
              <span className={assetStyles.heroSummaryValueRow}>
                <strong className={`${assetStyles.heroSummaryValue} ${leadStyles.leadOwnerSummaryText}`}>{card.value}</strong>
              </span>
              <span className={`${assetStyles.heroSummaryFooter} ${assetStyles.heroTotalFooter} ${leadStyles.leadOwnerSummaryFooter}`}>
                <small className={leadStyles.leadOwnerSummaryText}>{card.caption}</small>
              </span>
            </>}
          </button>
        ))}
      </section>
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
      <div className={`${s.tools} ${s.controlBar}`}>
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
        <FriendlySelect
          className={s.toolbarSelect}
          appearance="owner"
          label="Discovery visibility"
          value={filter}
          onChange={filterBy}
          options={[
            { value: "", label: "All visibility" },
            { value: "visible", label: "Visible" },
            { value: "hidden", label: "Hidden" },
            { value: "missing", label: "Missing options" },
          ]}
        />
        <button
          type="button"
          className={s.action}
          aria-haspopup="dialog"
          disabled={!ids.length}
          onClick={() => {
            const selectedIds = new Set(ids);
            openSettings(rows.filter(asset => selectedIds.has(asset.id)), true);
          }}
        >
          Bulk actions
        </button>
        <button type="button" className={s.primary} aria-label="Discovery settings"
          aria-haspopup="dialog" onClick={() => setShowSettings(true)}>
          <SettingsIcon /> Settings
        </button>
      </div>
      {incomplete.length > 0 && ids.length === 0 && (
        <aside className={s.completion} aria-label="Open to preferences">
          <div>
            <strong>{incomplete.length} visible {incomplete.length === 1 ? "asset has" : "assets have"} no “Open to” options</strong>
            <div>Let others know which enquiries you welcome. This is optional.</div>
          </div>
          {filter !== "missing" && <button type="button" className={s.action} onClick={() => filterBy("missing")}>Review assets</button>}
          <button type="button" className={s.primary} onClick={() => openSettings(incomplete, true)}>
            Set options for {incomplete.length}
          </button>
        </aside>
      )}
      {showSettings && (
        <DiscoverySettingsModal
          enabled={enabled}
          owner={data.owner}
          onClose={() => setShowSettings(false)}
          onSaved={(participationEnabled) => {
            setData({ ...data, participationEnabled, enquiries: participationEnabled ? enquiries : [] });
            refreshInbox(v => v + 1);
            window.dispatchEvent(new Event("aim4price-notifications-updated"));
            setIds([]);
            setShowSettings(false);
          }}
        />
      )}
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
        <p role="status" className={s.message}>
          {!assets.length
            ? "No eligible machinery or equipment in your Asset Register."
            : query.trim()
              ? <>No assets match your search.<SearchRecovery query={query} change={setQuery}
                  removeFilters={filter ? () => filterBy("") : undefined} /></>
              : filter === "missing"
                ? "No visible assets are missing Open to options."
                : filter === "hidden"
                  ? "None of your assets are hidden from Discovery."
                  : "None of your assets are visible in Discovery."}
          {assets.length > 0 && <button type="button" onClick={() => { setQuery(""); filterBy(""); }}>Clear filters</button>}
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
            <button
              type="button"
              data-missing={missing(a) || undefined}
              className={a.interests.length ? s.editTags : s.addOptions}
              aria-label={
                (a.interests.length
                  ? "Edit options for "
                  : "Add options for ") + title(a)
              }
              onClick={() => openSettings([a])}
            >
              {a.interests.length ? (
                <InterestTags values={a.interests} />
              ) : (
                "+ Add options"
              )}
            </button>
          </div>
          <Switch
            label={"Discovery visibility for " + title(a)}
            checked={shown(a)}
            onClick={() => toggle([a.id], !shown(a))}
          />
          <button
            className={s.action}
            aria-label={"Settings for " + title(a)}
            onClick={() => openSettings([a])}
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
        className={reviewing && !checking && enquiries.length ? enquiryStyles.panel : settings ? s.modal + " " + s.settings : s.modal}
        aria-labelledby="manage-title"
        onClick={event => {
          if (busy || event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right ||
              event.clientY < rect.top || event.clientY > rect.bottom) close();
        }}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        {reviewing && !checking && enquiries.length ? (
          <DiscoveryEnquiry
            titleId="manage-title"
            assetName={title(enquiries[0].asset)}
            requesterAccountType={enquiries[0].requesterAccountType}
            createdAtIso={enquiries[0].createdAtIso}
            message={enquiries[0].requesterMessage}
            busy={busy}
            error={error}
            closeButton={<ShareModalCloseButton aria-label="Close Discovery enquiry" disabled={busy} onClick={close} />}
            onDecision={approve => save("/api/asset-discovery/enquiries/" + encodeURIComponent(enquiries[0].id), {
              decision: approve ? "approve" : "deny",
            })}
          />
        ) : <>
        <div className={s.modalHeader}>
          <div>
            <h2 id="manage-title">
              {settings
                ? selected ? title(selected) : "Asset settings"
                : panel?.kind === "inbox"
                  ? "Enquiries"
                  : panel?.kind === "enable"
                    ? "Turn on Discovery?"
                    : panel?.kind === "visibility" && panel.visible
                      ? "Show in Discovery?"
                      : "Hide from Discovery?"}
            </h2>
            {settings && <p>{selected ? meta(selected) :
              `${settings.assets.length} asset${settings.assets.length === 1 ? "" : "s"} selected`}</p>}
          </div>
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
          {settings && (
            <>
              <div className={s.columns}>
                <div>
                  <h3>Visibility</h3>
                  <div className={s.visibility}>
                    <Switch
                      detail="eye"
                      label="Show in Discovery"
                      checked={current.visible}
                      disabled={!enabled && settings.initial.visible !== true}
                      onClick={() => cycle("visible")}
                    />
                    <Switch
                      detail="globe"
                      label="Allow public preview"
                      checked={current.visible === false ? false : current.publicPreview}
                      disabled={current.visible !== true}
                      onClick={() => cycle("publicPreview")}
                    />
                  </div>
                </div>
                <div>
                  <h3>Open to</h3>
                  <div className={s.choices}>
                    {interests.map((v) => (
                      <label key={v}>
                        <input
                          type="checkbox"
                          checked={current[v] === true}
                          ref={input => {
                            if (input) input.indeterminate = current[v] === undefined;
                          }}
                          onChange={() => cycle(v)}
                        />
                        {v}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              {!enabled && (
                <p>
                  Discovery is off. Your preferences apply when you turn it on.
                </p>
              )}
              {edits.visible === false && (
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
          {reviewing && !error && <p role="status">{checking ? "Checking enquiries…" : "No pending enquiries."}</p>}
          {error && <p role="alert">{error}</p>}
          <footer>
            {settings?.bulk && (
              <div className={s.privacy}>
                <span className={s.mixed} aria-hidden="true">−</span>
                Mixed settings stay unchanged unless edited.
              </div>
            )}
            {selected && (
              <div className={s.privacy}>
                <svg
                  width="23"
                  height="23"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <rect x="4" y="10" width="16" height="12" rx="2" />
                  <path d="M7 10V7a5 5 0 0 1 10 0v3" />
                </svg>
                Photos and contact details require your approval.
              </div>
            )}
            <button className={s.action} onClick={close}>
              {panel?.kind === "inbox" ? "Close" : "Cancel"}
            </button>
            {settings && (
              <button
                className={s.primary}
                disabled={!Object.keys(edits).length}
                onClick={saveSettings}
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
        </>}
      </dialog>
    </div>
  );
}
