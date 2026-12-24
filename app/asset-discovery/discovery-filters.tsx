"use client";

import { useEffect, useState } from "react";
import FriendlySelect from "../account/friendly-select";
import manage from "./manage.module.css";
import s from "./filters.module.css";

export const defaults = {
  province:"all",
  minPrice:"", maxPrice:"", status:"all", interest:"", period:"all", pinned:"",
};
type Criteria = typeof defaults;
type Option = {value:string; label:string};
type Props = {
  value: Criteria;
  prices?: boolean;
  provinces: Option[];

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

function PriceRange({value,apply}:Pick<Props,"value"|"apply">) {
  const [min,setMin] = useState(value.minPrice);
  const [max,setMax] = useState(value.maxPrice);
  const reversed = !!min && !!max && Number(min)>Number(max);
  useEffect(() => {
    setMin(value.minPrice);
    setMax(value.maxPrice);
  },[value.minPrice,value.maxPrice]);
  useEffect(() => {
    if (reversed || (min === value.minPrice && max === value.maxPrice)) return;
    const timer = window.setTimeout(()=>apply({...value,minPrice:min,maxPrice:max}),250);
    return ()=>window.clearTimeout(timer);
  },[min,max,reversed,value,apply]);
  return <div className={s.range} role="group" aria-label="Asking price (R excl. VAT)">
    <input aria-label="Asking price (R excl. VAT) minimum" inputMode="numeric" placeholder="Min R"
      value={min} maxLength={15} onChange={e=>setMin(e.target.value.replace(/\D/g,""))}/>
    <span>–</span>
    <input aria-label="Asking price (R excl. VAT) maximum" inputMode="numeric" placeholder="Max R"
      value={max} maxLength={15} onChange={e=>setMax(e.target.value.replace(/\D/g,""))}/>
    {reversed && <small role="alert">Minimum exceeds maximum</small>}
  </div>;
}

export default function DiscoveryFilters({value,provinces,prices,personal,apply}:Props) {
  const choices = [{value:"all",label:"All provinces"},...provinces.filter(p=>p.value && p.value!=="all")];
  if (!choices.some(p=>p.value===value.province)) choices.push({value:value.province,label:value.province});
  return <>
    <FriendlySelect className={`${manage.toolbarSelect} ${s.province}`} appearance="owner" label="Province"
      options={choices} value={value.province} onChange={province=>apply({...value,province})}/>
    {prices && <PriceRange value={value} apply={apply}/>}
    {personal && <button type="button" aria-pressed={value.pinned==="1"} className={s.pin}
      onClick={()=>apply({...value,pinned:value.pinned?"":"1"})}>
      <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill="none" aria-hidden="true">
        <path d="M14 3l7 7-3 1-4 4-1 5-9-9 5-1 4-4zM8 16l-6 6"/>
      </svg>Pinned only
    </button>}
  </>;
}
