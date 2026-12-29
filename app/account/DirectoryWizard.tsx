import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import SettingsDetailIcon, { type SettingsIconName } from "../../components/SettingsDetailIcon";
import AssetFlowProgress from "../../components/asset-register/AssetFlowProgress";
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
  copy: { title: string; focus: string; focusExample: string };
  dealer: boolean;
  listed: boolean;
  shared: boolean;
  busy: boolean;
  blocked: boolean;
  notice: ReactNode;
  close: () => void;
  save: (enabled: boolean) => Promise<void>;
  upload: (event: ChangeEvent<HTMLInputElement>) => void;
};

const slides = {
  1: ["Join the partner directory?", "You can change this anytime."],
  2: ["Business details", "Your business details are saved together on the final step."],
  3: ["Business address", "Owners will see your town and province. Any street details you add will also be public."],
  4: ["Areas serviced", "Where do you offer your services?"],
  5: ["Services offered", "Select all the services your business offers."],
  6: ["Brands supplied or serviced", "Which brands do you work with?"],
  7: ["About your business", "Introduce your business to asset owners."],
  8: ["Preview your listing", ""],
};
const services: Record<string, string[]> = {
  Dealer: ["Trade-ins", "Valuations", "Parts", "Repairs", "Servicing", "Checkups", "New equipment", "Used equipment", "Equipment hire"],
  Accountant: ["Asset registers", "Depreciation", "Disposals", "Bookkeeping", "Tax returns", "VAT returns"],
  Financier: ["Asset finance", "Refinancing", "Settlement quotes", "Leasing", "Vehicle finance", "Equipment finance"],
  Insurer: ["Cover reviews", "Policy updates", "Claims assistance", "Quotes", "Renewals", "Risk assessments"],
  "Licence renewal partner": ["Licence renewals", "Registrations", "Ownership transfers", "Deregistration", "Roadworthy tests", "Permit applications"],
};
const provinces = ["Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo", "Mpumalanga", "Northern Cape", "North West", "Western Cape"];
const brands = ["AGCO", "Bell", "BMW", "Case IH", "Caterpillar", "CLAAS", "Deutz-Fahr", "FAW", "Fendt", "Ford", "Hino", "Hyundai", "Isuzu", "JCB", "John Deere", "Komatsu", "Kubota", "Landini", "MAN", "Massey Ferguson", "Mercedes-Benz", "New Holland", "Nissan", "Scania", "Toyota", "Valtra", "Volkswagen", "Volvo"];
const split = (value = "") => value.split(",").map(item => item.trim()).filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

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
      const checked = selected.some(value => same(value, item));
      return <label key={item}>
        <input type="checkbox" checked={checked} onChange={() => change(checked
          ? selected.filter(value => !same(value, item)) : [...selected, item])} />
        <span>{item}</span>
      </label>;
    })}
  </div>;
}

export default function DirectoryWizard({
  step, go, draft: d, update, audience, copy, dealer, listed, shared, busy, blocked, notice, close, save, upload,
}: Props) {
  const [panel, setPanel] = useState<"edit" | "hide" | "areas" | "brands" | "custom" | null>(null);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<string[]>([]);
  const [original] = useState(d);
  const [beforeEdit, setBeforeEdit] = useState(d);
  const logo = useRef<HTMLInputElement>(null);
  const flow: PartnerDirectoryStep[] = dealer ? [2,3,4,5,6,7,8] : [2,3,4,5,7,8];
  const index = flow.indexOf(step);
  const picking = panel === "areas" || panel === "brands";
  const area = d.partnerServiceArea || "";
  const selected = split(d.partnerServices);
  const suggested = services[audience === "Dealer" && !dealer ? "" : audience || ""] || ["Consulting", "Sales", "Support"];
  const options = [...suggested, ...selected.filter(item => !suggested.some(name => same(name, item)))];
  const title = panel === "edit" ? "Edit listing" : panel === "hide" ? "Hide your listing?"
    : panel === "areas" ? "Select areas" : panel === "brands" ? "Select brands" : slides[step][0];
  const hint = panel === "edit" ? "Choose a section to change." : panel === "hide" ? "Your details will stay saved and owners won’t see your listing."
    : panel === "areas" ? "Choose provinces or add towns." : panel === "brands" ? "Select all the brands you work with." : slides[step][1];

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
    if (target === 6 && !d.partnerBrandFocus.trim()) return "Choose the brands you work with.";
    return "";
  }
  function submit() {
    if (busy || blocked) return;
    if (panel === "hide") { void save(false); return; }
    if (panel === "edit" || step === 1) return;
    if (picking) {
      const values = [...choices];
      if (query.trim()) return setError("Select a match or add the name before continuing.");
      const value = values.join(", ");
      if (!value) return setError("Select at least one option.");
      if (value.length > (step === 4 ? 300 : 200)) return setError("Your selection is too long. Remove an item to continue.");
      advance(step === 4 ? { partnerServiceArea: value } : { partnerBrandFocus: value });
      return;
    }
    if (panel === "custom") { addService(); return; }
    if (step === 8) {
      for (const target of flow) {
        const message = validate(target);
        if (message) {
          setBeforeEdit(d);
          setEditing(true);
          move(target);
          setError(message);
          return;
        }
      }
      void save(true);
      return;
    }
    const message = validate(step);
    if (message) return setError(message);
    advance();
  }
  function addService() {
    const value = query.trim();
    if (!value || value.includes(",")) return setError("Enter one service at a time.");
    if (!selected.some(item => same(value, item))) update({ partnerServices: [...selected, value].join(", ") });
    move(5);
  }
  function pick(kind: "areas" | "brands") {
    const value = kind === "areas" ? area : d.partnerBrandFocus;
    setChoices(["Nationwide", "All brands"].includes(value) ? [] : split(value));
    setPanel(kind);
    setError("");
  }
  function field(key: keyof Pick<ProfileDraft, "displayName" | "businessName" | "marketplaceEmail" | "phone" | "websiteUrl" | "province" | "townCity" | "addressLine1" | "addressLine2" | "partnerBrandFocus">,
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
    {step === 7 && <input ref={logo} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />}
    <button type="button" className={ui.link} onClick={() => step === 7 ? logo.current?.click() : setPanel("edit")}>
      <SettingsDetailIcon name="edit" />{step === 8 ? "Edit listing" : d.logoUrl ? "Change logo" : "Upload logo"}
    </button>
  </div>;
  const details = [
    ["Address", [d.addressLine1, d.addressLine2, d.townCity, d.province].filter(Boolean).join(", ")],
    ["Areas serviced", area], ["Services", d.partnerServices], [dealer ? "Brands" : copy.focus, d.partnerBrandFocus],
  ];
  const catalog = panel === "areas" ? provinces : brands;
  const matches = catalog.filter(item => item.toLowerCase().includes(query.trim().toLowerCase()));
  const automatic = !panel && (step === 1 || step === 4 || step === 6);
  const action = panel === "hide" ? "Hide listing" : panel === "custom" ? "Add service"
    : step === 8 ? shared ? "Submit for review" : listed ? "Save changes" : "Publish listing"
    : editing ? "Return to preview" : "Next";
  return <>
    <div className={styles.accountWizardBody} key={step + (panel || "")}>
      <div className={styles.modalHeader + " " + styles.progressHeader}>
        <h2 id="partner-directory-modal-title">{title}</h2>
        {hint && <p>{hint}</p>}
        <button type="button" className={styles.modalCloseButton} onClick={close} aria-label="Close partner directory editor" data-modal-close="true">×</button>
        {step > 1 && step < 8 && !editing && <AssetFlowProgress label="Partner directory progress"
          steps={flow.map(id => ({ id:String(id), label:slides[id][0] }))} current={index} reviewed={flow.slice(0,index).map(String)} />}
      </div>
      {notice}
      {error && <p className={styles.modalInlineNoticeError} role="alert">{error}</p>}
      {!blocked && <form id="partner-directory-form" onSubmit={event => { event.preventDefault(); submit(); }}
        className={ui.content} onChange={() => setError("")}>
        <fieldset disabled={busy}>
          {panel === "edit" ? <div className={ui.options}>
            {flow.filter(id => id !== 8).map(id => <button key={id} type="button" onClick={() => {
              setBeforeEdit(d); setEditing(true); move(id);
            }}>{id === 6 ? "Brands" : slides[id][0]}</button>)}
            {listed && <button type="button" onClick={() => setPanel("hide")}>Hide listing</button>}
          </div> : panel === "hide" ? null : picking ? <>
            <label className={styles.field}><span>{step === 4 ? "Town or province" : "Brand"}</span>
              <span className={styles.settingsInput}><SettingsDetailIcon name="discovery" />
                <input autoFocus value={query} maxLength={100} placeholder="Search or add a name" onChange={event => setQuery(event.target.value)} />
              </span>
            </label>
            {query.trim() && ![...choices, ...matches].some(item => same(item,query.trim())) &&
              <button className={ui.link} type="button" onClick={() => {
                if (query.includes(",")) return setError("Add one name at a time.");
                setChoices([...choices, query.trim()]); setQuery(""); setError("");
              }}>+ Add {query.trim()}</button>}
            <Selection selected={choices} options={[...choices,...matches.filter(item => !choices.some(value => same(value,item)))]}
              change={values => { setChoices(values); setQuery(""); }} />
          </> : step === 1 ? <Choices items={[
            ["business", "Yes, show my business", "Let owners find and contact you.", () => { setEditing(false); move(2); }],
            ["lock", "No, keep it private", "Save my details without listing them.", () => listed ? setPanel("hide") : close()],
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
            ["discovery", "Selected areas", "Choose towns or provinces.", () => pick("areas")],
            ["globe", "Nationwide", "Serve all of South Africa.", () => advance({ partnerServiceArea:"Nationwide" })],
          ]} /> : step === 5 ? <>
            <Selection selected={selected} options={options} change={values => update({partnerServices:values.join(", ")})} />
            {panel === "custom" ? <label className={styles.field}><span>New service</span>
              <span className={styles.settingsInput}><SettingsDetailIcon name="assignments" />
                <input autoFocus maxLength={100} value={query} onChange={event => setQuery(event.target.value)} />
              </span></label> :
              <button type="button" className={ui.link} onClick={() => setPanel("custom")}>+ Add another service</button>}
            {!dealer && field("partnerBrandFocus", copy.focus + " (optional)", "business", copy.focusExample)}
          </> : step === 6 ? <Choices items={[
            ["listings", "All brands", "We work with all brands.", () => advance({partnerBrandFocus:"All brands"})],
            ["discovery", "Specific brands", "Choose the brands you work with.", () => pick("brands")],
          ]} /> : step === 7 ? <>
            {identity}
            <label className={styles.field}><span className={ui.counter}>Business description (optional)
              <span>{d.partnerDescription.length} / 500</span></span>
              <textarea maxLength={500} value={d.partnerDescription} onChange={event => update({partnerDescription:event.target.value})}
                placeholder="Tell owners what you do and what makes your business different." />
            </label>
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
      {!automatic && panel !== "edit" && <button type="submit" form="partner-directory-form" className={styles.primaryButton}
        disabled={busy}>{busy ? "Saving..." : action}</button>}
    </div>}
  </>;
}
