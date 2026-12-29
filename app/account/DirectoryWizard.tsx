import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import SettingsDetailIcon, { type SettingsIconName } from "../../components/SettingsDetailIcon";
import AssetFlowProgress from "../../components/asset-register/AssetFlowProgress";
import type { partnerDirectoryCopy } from "../../lib/partner-directory-copy";
import { entryKey, provinces, selectedProvinces, specificEntries, splitEntries, uniqueEntries } from "../../lib/directory-options";
import type { ProfileDraft } from "./account-client";
import styles from "./page.module.css";
import ui from "./DirectoryWizard.module.css";

export type PartnerDirectoryStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
type Props = {
  step: PartnerDirectoryStep;
  go: (step: PartnerDirectoryStep) => void;
  draft: ProfileDraft;
  update: (patch: Partial<ProfileDraft>) => void;
  audience: string | null;
  copy: ReturnType<typeof partnerDirectoryCopy>;
  listed: boolean;
  shared: boolean;
  busy: boolean;
  blocked: boolean;
  notice: ReactNode;
  close: () => void;
  closeButton: ReactNode;
  save: (enabled: boolean) => Promise<void>;
  upload: (event: ChangeEvent<HTMLInputElement>) => void;
};

const slides = {
  1: ["Join the partner directory?", "You can change this anytime."],
  2: ["Business details", "Your business details are saved together on the final step."],
  3: ["Business address", "Owners will see your town and province. Any street details you add will also be public."],
  4: ["Areas serviced", "Where do you offer your services?"],
  5: ["Services offered", "Select all the services your business offers."],
  6: ["Specialisation", ""],
  7: ["About your business", "Add a logo and a short description to your listing."],
  8: ["Preview your listing", "Check your details before saving."],
};
const services: Record<string, string[]> = {
  Dealer: ["Trade-ins", "Valuations", "Parts", "Repairs", "Servicing", "Checkups", "New equipment", "Used equipment", "Equipment hire"],
  Accountant: ["Asset registers", "Depreciation", "Disposals", "Bookkeeping", "Tax returns", "VAT returns"],
  Financier: ["Asset finance", "Refinancing", "Settlement quotes", "Leasing", "Vehicle finance", "Equipment finance"],
  Insurer: ["Cover reviews", "Policy updates", "Claims assistance", "Quotes", "Renewals", "Risk assessments"],
  "Licence renewal partner": ["Licence renewals", "Registrations", "Ownership transfers", "Deregistration", "Roadworthy tests", "Permit applications"],
};
const flow: PartnerDirectoryStep[] = [1,2,3,4,5,6,7,8];

function Choices({ items }: { items: [SettingsIconName, string, string, () => void][] }) {
  return <div className={ui.choices}>
    {items.map(([icon, title, description, select]) =>
      <button key={title} type="button" onClick={select}>
        <span><SettingsDetailIcon name={icon} /></span>
        <strong>{title}</strong><small>{description}</small>
      </button>)}
  </div>;
}

function Selection({ options, selected, change }: {
  options: string[]; selected: string[]; change: (values: string[]) => void;
}) {
  return <div className={ui.options}>
    {options.map(item => {
      const checked = selected.includes(item);
      return <label key={item}>
        <input type="checkbox" checked={checked} onChange={() => change(checked
          ? selected.filter(value => value !== item) : [...selected, item])} />
        <span>{item}</span>
      </label>;
    })}
  </div>;
}

export default function DirectoryWizard({
  step, go, draft: d, update, audience, copy, listed, shared, busy, blocked, notice, close, closeButton, save, upload,
}: Props) {
  const [panel, setPanel] = useState<"hide" | "areas" | "specific" | "custom" | null>(null);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<string[]>([]);
  const [original] = useState(d);
  const [beforeEdit, setBeforeEdit] = useState(d);
  const logo = useRef<HTMLInputElement>(null);

  const list = useRef<HTMLDivElement>(null);
  const manual = useRef<HTMLInputElement>(null);
  const index = flow.indexOf(step);
  const area = d.partnerServiceArea || "";
  const suggested = services[audience || ""] || ["Consulting", "Sales", "Support"];
  const selected = uniqueEntries(splitEntries(d.partnerServices), suggested);
  const options = [...suggested, ...selected.filter(item => !suggested.includes(item))];
  const label = (id: PartnerDirectoryStep) => id === 1 ? "Visibility" : id === 6 ? copy.focus : slides[id][0];
  const title = panel === "hide" ? "Hide your listing?" : panel === "areas" ? "Select provinces"
    : panel === "specific" ? copy.specific : step === 6 ? copy.heading : slides[step][0];
  const hint = panel === "hide" ? "Your details will stay saved and owners won’t see your listing."
    : panel === "areas" ? "Select the provinces you serve." : panel === "specific" ? copy.instruction
    : step === 6 ? copy.hint : slides[step][1];

  function edit(target: PartnerDirectoryStep) {
    setBeforeEdit(d);
    setEditing(true);
    move(target);
  }
  function move(target: PartnerDirectoryStep) {
    setPanel(null);
    setQuery("");
    setError("");
    go(target);
  }
  function advance(patch: Partial<ProfileDraft> = {}) {
    update(patch);
    move(editing ? 8 : flow[index + 1]);
  }
  function back() {
    if (panel) { move(step); return; }
    if (editing && step !== 8) { update(beforeEdit); move(8); return; }
    setEditing(false);
    move(flow[index - 1] ?? 1);
  }
  function validate(target: PartnerDirectoryStep) {
    if (target === 2) {
      if (d.businessName.trim().length < 2) return "Enter your business name.";
      if (!/^[+\d ()-]+$/.test(d.phone.trim()) || d.phone.replace(/\D/g, "").length < 7) return "Enter a valid contact number.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.marketplaceEmail.trim())) return "Enter a valid business email.";
      if (d.websiteUrl.trim()) {
        try {
          const site = new URL(/^https?:\/\//i.test(d.websiteUrl) ? d.websiteUrl : "https://" + d.websiteUrl);
          if (!site.hostname.includes(".") || site.username || site.password) return "Enter a valid website link.";
        } catch { return "Enter a valid website link."; }
      }
    }
    if (target === 3 && (!d.townCity.trim() || !d.province.trim())) return "Enter your province and town or city.";
    if (target === 4 && !area.trim()) return "Choose where you offer your services.";
    if (target === 5 && !selected.length) return "Select or add at least one service.";
    if (target === 5 && shared && selected.length > 30) return "Choose up to 30 services.";
    if (target === 6 && !d.partnerBrandFocus.trim()) return copy.hint;
    return "";
  }
  function submit() {
    if (busy || blocked) return;
    if (panel === "hide") { if (listed) void save(false); else close(); return; }
    if (step === 1) return;
    if (panel === "areas") {
      if (!choices.length) return setError("Select at least one province.");
      return advance({ partnerServiceArea: choices.join(", ") });
    }
    if (panel === "specific") {
      if (query.trim()) return setError("Click Add or press Enter before continuing.");
      if (!choices.length) return setError(copy.instruction);
      return advance({ partnerBrandFocus: choices.join(", ") });
    }
    if (panel === "custom") { addService(); return; }
    if (step === 8) {
      for (const target of flow) {
        const message = validate(target);
        if (message) {
          edit(target);
          setError(message);
          return;
        }
      }
      void save(true);
      return;
    }
    const message = validate(step);
    if (message) return setError(message);
    advance(step === 5 ? { partnerServices: selected.join(", ") } : {});
  }
  function addService() {
    const value = query.trim();
    if (!value || value.includes(",")) return setError("Enter one service at a time.");
    const values = uniqueEntries([...selected, ...splitEntries(value)], suggested);
    if (values.length === selected.length) return setError("This service is already selected.");
    update({ partnerServices: values.join(", ") });
    move(5);
  }
  function addEntry() {
    const value = query.trim().replace(/\s+/g, " ");
    if (!entryKey(value) || value.includes(",") || !specificEntries(value, copy.all).length) return setError(copy.instruction);
    const values = uniqueEntries([...choices, value]);
    if (values.length === choices.length) return setError("This entry has already been added.");
    if (shared && values.join(", ").length > 200) return setError("The combined list can contain up to 200 characters.");
    setChoices(values);
    setQuery("");
    setError("");
    manual.current?.focus();
    requestAnimationFrame(() => {
      if (list.current) list.current.scrollTop = list.current.scrollHeight;
    });
  }
  function pick(kind: "areas" | "specific") {
    setChoices(kind === "areas" ? selectedProvinces(area) : specificEntries(d.partnerBrandFocus, copy.all));
    setPanel(kind);
    setError("");
  }
  function field(key: keyof Pick<ProfileDraft, "displayName" | "businessName" | "marketplaceEmail" | "phone" | "websiteUrl" | "province" | "townCity" | "addressLine1" | "addressLine2">,
    label: string, icon: SettingsIconName, placeholder = label, wide = false) {
    return <label className={styles.field + (wide ? " " + styles.fullWidth : "")}>
      <span>{label}</span><span className={styles.settingsInput}><SettingsDetailIcon name={icon} />
        <input value={d[key]} placeholder={placeholder} inputMode={key === "phone" ? "tel" : key === "marketplaceEmail" ? "email" : key === "websiteUrl" ? "url" : "text"}
          onChange={event => {
            const value = event.target.value;
            update(key === "townCity" && area && area === d.townCity ? {townCity:value, partnerServiceArea:value} : {[key]:value});
          }} />
      </span>
    </label>;
  }
  const identity = <div className={ui.identity}>
    <div>{d.logoUrl ? <img src={d.logoUrl} alt="Business logo" /> : <SettingsDetailIcon name="business" />}</div>
    <div><strong>{d.businessName}</strong><span>{copy.title}</span></div>
    <details className={ui.jump}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
      onKeyDown={event => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}>
      <summary><SettingsDetailIcon name="listings" />Jump to section</summary>
      <div>{flow.slice(0, -1).map(id =>
        <button key={id} type="button" onClick={() => edit(id)}>{label(id)}</button>)}</div>
    </details>
  </div>;
  const details = [
    ["Address", [d.addressLine1, d.addressLine2, d.townCity, d.province].filter(Boolean).join(", ")],
    ["Areas serviced", area], ["Services", selected.join(", ")], [copy.focus, d.partnerBrandFocus],
  ];
  const automatic = !panel && (step === 1 || step === 4 || step === 6);
  const action = panel === "hide" ? "Hide listing" : panel === "custom" ? "Add service"
    : step === 8 ? shared ? "Submit for review" : listed ? "Save changes" : "Publish listing"
    : editing ? "Return to preview" : "Next";
  return <>
    <div className={panel === "specific" ? styles.accountWizardBody + " " + ui.specificBody : styles.accountWizardBody} key={step + (panel || "")}>
      <div className={styles.modalHeader + " " + styles.progressHeader}>
        <h2 id="partner-directory-modal-title">{title}</h2>
        {hint && <p>{hint}</p>}
        {closeButton}
        <AssetFlowProgress label="Partner directory progress"
          steps={flow.map(id => ({ id:String(id), label:label(id) }))} current={index} reviewed={flow.slice(0,index).map(String)} />
      </div>
      {notice}
      {error && <p className={styles.modalInlineNoticeError} role="alert">{error}</p>}
      {!blocked && <form id="partner-directory-form" onSubmit={event => { event.preventDefault(); submit(); }}
        className={ui.content} onChange={() => setError("")}>
        <fieldset disabled={busy}>
          {panel === "hide" ? null : panel === "areas" ?
            <Selection options={provinces} selected={choices} change={setChoices} />
          : panel === "specific" ? <>
            <div className={ui.entry}>
              <label className={styles.field}><span>{copy.label}</span>
                <input ref={manual} autoFocus value={query} maxLength={100} placeholder={copy.placeholder}
                  onChange={event => setQuery(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      addEntry();
                    }
                  }} />
              </label>
              <button type="button" className={styles.primaryButton} onClick={addEntry}>+ Add</button>
            </div>
            {choices.length > 0 && <div className={ui.entries}>
              <strong>{copy.added}</strong>
              <div ref={list} className={ui.entryList} role="region" aria-label={copy.added} tabIndex={0}>
                {choices.map(value => <div key={value}><span>{value}</span>
                  <button type="button" className={ui.bin} title={"Remove " + value} aria-label={"Remove " + value} onClick={() => {
                    setChoices(choices.filter(item => item !== value));
                    setError("");
                  }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/></svg>
                  </button>
                </div>)}
              </div>
            </div>}
          </> : step === 1 ? <Choices items={[
            ["business", "Yes, show my business", "Let owners find and contact you.", () => advance()],
            ["lock", "No, keep it private", "Save my details without listing them.", () => listed || editing ? setPanel("hide") : close()],
          ]} /> : step === 2 ? <div className={styles.wizardFieldGrid}>
            {field("displayName", "Full name", "person")}
            {field("businessName", "Business name", "business")}
            {field("marketplaceEmail", "Business email", "email", "business@email.co.za")}
            {field("phone", "Contact details", "phone", "Contact number")}
            {field("websiteUrl", "Website link", "globe", "https://your-business.co.za", true)}
          </div> : step === 3 ? <>
            <div className={styles.wizardFieldGrid}>
              {field("province", "Province", "location")}
              {field("townCity", "Town / city", "location", "Town or city")}
              {field("addressLine1", "Street address (optional)", "location", "Street address")}
              {field("addressLine2", "Address line 2 (optional)", "location", "Building, unit or area")}
            </div>
            <small>Changes will also update your business address.</small>
          </> : step === 4 ? <Choices items={[
            ["location", d.townCity.length > 18 ? "Local only" : d.townCity + " only", "Serve your town or city.", () => advance({ partnerServiceArea:d.townCity.trim() })],
            ["discovery", "Selected provinces", "Choose one or more.", () => pick("areas")],
            ["globe", "Nationwide", "Serve all of South Africa.", () => advance({ partnerServiceArea:"Nationwide" })],
          ]} /> : step === 5 ? <>
            <Selection selected={selected} options={options} change={values => update({partnerServices:values.join(", ")})} />
            {panel === "custom" ? <label className={styles.field}><span>New service</span>
              <span className={styles.settingsInput}><SettingsDetailIcon name="assignments" />
                <input autoFocus maxLength={100} value={query} onChange={event => setQuery(event.target.value)} />
              </span></label> :
              <button type="button" className={ui.link} onClick={() => setPanel("custom")}>+ Add another service</button>}
          </> : step === 6 ? <Choices items={[
            [copy.icon, copy.all, copy.allHint, () => advance({partnerBrandFocus:copy.all})],
            ["discovery", copy.specific, copy.specificHint, () => pick("specific")],
          ]} /> : step === 7 ? <>
            <div className={ui.about}>
              <div className={ui.logo}>
                <strong>Business logo</strong>
                <div>{d.logoUrl ? <img src={d.logoUrl} alt="Business logo" /> : <SettingsDetailIcon name="business" />}</div>
                <input ref={logo} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />
                <button type="button" className={styles.secondaryButton} onClick={() => logo.current?.click()}>
                  <SettingsDetailIcon name="edit" />{d.logoUrl ? "Change logo" : "Upload logo"}
                </button>
              </div>
              <label className={styles.field}><span className={ui.counter}>Business description (optional)
                <span>{d.partnerDescription.length} / 500</span></span>
                <textarea maxLength={500} value={d.partnerDescription} onChange={event => update({partnerDescription:event.target.value})}
                  placeholder="What does your business do?" />
              </label>
            </div>
          </> : <section className={ui.preview} aria-label="Directory listing preview">
            {identity}
            {d.partnerDescription && <p>{d.partnerDescription}</p>}
            <dl>{details.filter(([,value]) => value.trim()).map(([label,value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <div className={ui.contacts}>
              {d.phone && <span><SettingsDetailIcon name="handset" />{d.phone}</span>}
              {d.marketplaceEmail && <span><SettingsDetailIcon name="email" />{d.marketplaceEmail}</span>}
              {d.websiteUrl && <span><SettingsDetailIcon name="globe" />{d.websiteUrl}</span>}
            </div>
          </section>}
        </fieldset>
      </form>}
    </div>
    {!blocked && (step !== 1 || panel) && <div className={styles.actionsRow + " " + styles.wizardActions}>
      {step === 7 && <button className={ui.skip} type="button" disabled={busy} onClick={() => advance({
        partnerDescription:(editing ? beforeEdit : original).partnerDescription, logoUrl:(editing ? beforeEdit : original).logoUrl,
      })}>Skip</button>}
      <button className={styles.secondaryButton} type="button" disabled={busy} onClick={back}>Back</button>
      {!automatic && <button type="submit" form="partner-directory-form" className={styles.primaryButton}
        disabled={busy}>{busy ? "Saving..." : action}</button>}
    </div>}
  </>;
}
