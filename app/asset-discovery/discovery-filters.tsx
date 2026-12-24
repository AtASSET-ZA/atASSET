"use client";

import FriendlySelect from "../account/friendly-select";
import manage from "./manage.module.css";
import s from "./filters.module.css";

export const defaults = {
  province:"all",
  status:"all", interest:"", period:"all",
};
type Criteria = typeof defaults;
type Option = {value:string; label:string};
type Props = {
  value: Criteria;
  provinces: Option[];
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

export default function DiscoveryFilters({value,provinces,apply}:Props) {
  const choices = [{value:"all",label:"All provinces"},...provinces.filter(p=>p.value && p.value!=="all")];
  if (!choices.some(p=>p.value===value.province)) choices.push({value:value.province,label:value.province});
  return <FriendlySelect className={`${manage.toolbarSelect} ${s.province}`} appearance="owner" label="Province"
      options={choices} value={value.province} onChange={province=>apply({...value,province})}/>;
}
