"use client";

import { useRef, useState } from "react";
import FriendlySelect from "../account/friendly-select";
import { interests } from "../../lib/discovery-listing";
import s from "./filters.module.css";

export const defaults = {
  type:"all", province:"all", condition:"", minYear:"", maxYear:"",
  minPrice:"", maxPrice:"", status:"all", interest:"", period:"all", pinned:"",
};
type Criteria = typeof defaults;
type Option = {value:string; label:string};
type Props = {
  value: Criteria;
  types: Option[];
  provinces: Option[];
  dates?: Option[];
  statuses?: Option[];
  personal: boolean;
  apply:(next:Criteria)=>void;
};

export function addParams(params:URLSearchParams, filters:Partial<Criteria>) {
  for (const [key,value] of Object.entries(filters)) {
    if (value && value!=="all") params.set(key,value);
  }
}

export const activeCount = (filters:Criteria) =>
  Object.values(filters).filter(v=>v && v!=="all").length;

export function Matches({count,loading,filters,clear,search}:{
  count:number;loading:boolean;filters:Criteria;clear:()=>void;search:string;
}) {
  const active = activeCount(filters);
  if(!active && !search) return null;
  return <div className={s.matches}>
    <span role="status">{loading ? "Updating results…" : count+" "+(count===1?"match":"matches")}</span>
    {active>0 && <span>{active} {active===1?"filter":"filters"} applied</span>}
    <button type="button" onClick={clear}>Clear all</button>
  </div>;
}

const access = [
  {value:"all",label:"All access statuses"},
  {value:"required",label:"Approval required"},
  {value:"pending",label:"Awaiting approval"},
  {value:"approved",label:"Access approved"},
  {value:"temporarily_denied",label:"Access declined"},
];
const conditions = ["Excellent","Good","Fair","Used","Serious Wear","Poor","New","As new","Very good","Damaged","Refurbished","Requires attention"];
const options = (values:readonly string[])=>values.map(value=>({value,label:value}));

export default function DiscoveryFilters({value,types,provinces,dates,statuses,personal,apply}:Props) {
  const ref=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(defaults);
  const active=activeCount(value);
  const change=(key:keyof Criteria,next:string)=>setDraft(prev=>({...prev,[key]:next}));
  function select(key:keyof Criteria,label:string,items:Option[],all?:string) {
    const choices = all ? [{value:defaults[key],label:all},...items.filter(o=>o.value && o.value!=="all")] : [...items];
    if(draft[key] && !choices.some(o=>o.value===draft[key])) choices.push({value:draft[key],label:draft[key]});
    return <FriendlySelect inDialog appearance="owner" label={label} value={draft[key]}
      options={choices} onChange={next=>change(key,next)}/>;
  }
  const lastYear=new Date().getFullYear()+2;
  function range(label:string,from:"minYear"|"minPrice",to:"maxYear"|"maxPrice") {
    const year=from==="minYear";
    return <fieldset className={s.range}>
      <legend>{label}</legend>
      {[from,to].map((key,i)=><input key={key} aria-label={label+(i?" maximum":" minimum")}
        type="number" inputMode="numeric" placeholder={i?"Max":"Min"} value={draft[key]}
        min={year?1900:0} max={year?lastYear:999999999999999} step="1"
        onChange={e=>change(key,e.target.value)}/>)}
    </fieldset>;
  }
  const reversed=(min:string,max:string)=>min && max && Number(min)>Number(max);
  const error=reversed(draft.minYear,draft.maxYear) ? "Minimum year exceeds maximum year."
    : reversed(draft.minPrice,draft.maxPrice) ? "Minimum price exceeds maximum price." : "";
  return <>
    <button type="button" className={s.trigger} aria-label="Filters" aria-haspopup="dialog" onClick={()=>{
      setDraft(value);
      ref.current?.showModal();
    }}>
      <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true">
        <path d="M2 6h4m5 0h11M2 18h11m5 0h4"/><circle cx="8.5" cy="6" r="2.5"/><circle cx="15.5" cy="18" r="2.5"/>
      </svg>
      Filters{active>0 && <span>{active}</span>}
    </button>
    <dialog ref={ref} className={s.panel} aria-labelledby="discovery-criteria">
      <form onSubmit={event=>{
        event.preventDefault();
        if(error) return;
        ref.current?.close();
        apply(draft);
      }}>
        <header>
          <h2 id="discovery-criteria">{dates?"Advert filters":"Asset filters"}</h2>
          <button type="button" data-modal-close="true" aria-label="Close filters" onClick={()=>ref.current?.close()}>×</button>
        </header>
        <div className={s.fields}>
          {select("type","Asset type",types,"All types")}
          {select("province","Province",provinces,"All provinces")}
          {select("condition","Condition",options(conditions),"All conditions")}
          {range("Year","minYear","maxYear")}
          {dates ? range("Asking price (R excl. VAT)","minPrice","maxPrice") :
            select("interest","Open to",options(interests),"All options")}
          {(dates || personal) && select("status",dates?"Advert status":"Access status",statuses??access)}
          {dates && select("period","Date advertised",dates)}
          {personal && <label className={s.pin}><input type="checkbox" checked={draft.pinned==="1"}
            onChange={event=>change("pinned",event.target.checked?"1":"")}/>Pinned only</label>}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={()=>setDraft(defaults)}>Clear all</button>
          <button type="submit" disabled={!!error}>Apply filters</button>
        </footer>
      </form>
    </dialog>
  </>;
}
