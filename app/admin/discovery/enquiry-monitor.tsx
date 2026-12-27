"use client";

import ListPagination from '../../../components/ListPagination';
import { useEffect, useState } from "react";
import AdminSelect from "../../../components/AdminSelect";
import type { EnquiryReport } from "../../../lib/admin-discovery-enquiries";
import s from "./page.module.css";

const endpoint = "/api/admin/discovery/enquiries";
const statuses:Record<string,string> = {
  pending:"Pending", approved:"Approved", temporarily_denied:"Declined",
  retracted:"Retracted", revoked:"Revoked", expired:"Expired",
};
const formatter = new Intl.DateTimeFormat("en-ZA", {
  dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Johannesburg"
});
const date = (value:string) => formatter.format(new Date(value));
type Account = EnquiryReport["accounts"][number];
type Change = (payload:Record<string,unknown>) => Promise<void>;

function Controls({account,save,busy}:{account:Account;save:Change;busy:boolean}) {
  return <>
    <p>Account ID {account.user_id}</p>
    {account.flag_reason && <p><mark>{account.flag_reason}</mark> {account.flagged_at && date(account.flagged_at)}</p>}
    {account.suspended_reason && <p>Sending suspended · {account.suspended_reason}</p>}
    <form className={s.toolbar} onSubmit={event=>{
      event.preventDefault();
      const action = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value;
      if(action) void save({action,userId:account.user_id,reason:new FormData(event.currentTarget).get("reason")});
    }}>
      <label>Reason for this action<input name="reason" required maxLength={300} placeholder="Add a review note" /></label>
      {account.flag_reason && <button disabled={busy} type="submit" value="clear">Clear flag</button>}
      <button type="submit" disabled={busy} value={account.suspended_reason?"reinstate":"suspend"}>
        {account.suspended_reason?"Reinstate enquiries":"Suspend enquiries"}
      </button>
    </form>
    <small>Suspension only stops this account from sending new Discovery enquiries.</small>
  </>;
}

export default function EnquiryMonitor() {
  const [filters,setFilters] = useState({q:"",status:"",page:0,from:"",to:"",sender:""});
  const [range,setRange] = useState({from:"",to:""});
  const [senderName,setSenderName] = useState("");
  const [draft,setDraft] = useState("");
  const [report,setReport] = useState<EnquiryReport>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [version,refresh] = useState(0);

  useEffect(()=>{
    const stop = new AbortController();
    const params = new URLSearchParams({...filters,page:String(filters.page)});
    setError("");
    setReport(undefined);
    fetch(endpoint+"?"+params,{cache:"no-store",signal:stop.signal})
      .then(response=>{
        if(!response.ok) throw new Error();
        return response.json();
      }).then(data=>{if(!stop.signal.aborted) setReport(data);})
      .catch(()=>{if(!stop.signal.aborted) setError("Unable to load enquiries. Please refresh.");});
    return ()=>stop.abort();
  },[filters,version]);

  async function save(payload:Record<string,unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const result = await response.json();
      if(!response.ok || !result.ok) throw new Error(result.error || "Unable to save changes.");
      setNotice("Changes saved.");
      refresh(v=>v+1);
    } catch(e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {setBusy(false);}
  }

  const summary = report?.summary;
  const filteredCount = summary ? ({
    pending:summary.pending, approved:summary.approved, temporarily_denied:summary.declined,
    revoked:summary.revoked, retracted:summary.retracted, expired:summary.expired,
  } as Record<string, number>)[filters.status] ?? summary.total : 0;
  return <div className={s.monitor}>
    {error && <div role="alert">{error} <button onClick={()=>refresh(v=>v+1)}>Refresh</button></div>}
    {notice && <div role="status">{notice}</div>}
    {summary && report && <>
      <div className={s.metrics} role="group" aria-label="Filter enquiries by status">
        {([["","All enquiries",summary.total],["pending","Pending",summary.pending],
          ["approved","Approved",summary.approved],["temporarily_denied","Declined",summary.declined],
          ["revoked","Revoked",summary.revoked],["retracted","Retracted",summary.retracted],
          ["expired","Expired",summary.expired]] as const).map(([key,label,count])=>
          <button type="button" key={key} aria-pressed={key===filters.status}
            onClick={()=>setFilters({...filters,status:key===filters.status?"":key,page:0})}>
            <span>{label}</span><strong>{count}</strong>
          </button>)}
      </div>
      <small>Across all matching statuses · Unique enquirers {summary.people} · Assets {summary.assets} · Avg. response {summary.minutes===null?"—":summary.minutes<60?summary.minutes+" min":(summary.minutes/60).toFixed(1)+" h"}</small>
      <details>
        <summary>Enquiry limits · {report.limits.hourly} per hour · {report.limits.daily} per day · {report.limits.per_owner} per owner per day</summary>
        <p>Rolling limits apply per sending account, including retracted enquiries. Exceeding a limit flags the account for review.</p>
        <form className={s.toolbar} onSubmit={event=>{
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void save({action:"limits",hourly:Number(form.get("hourly")),daily:Number(form.get("daily")),per_owner:Number(form.get("per_owner"))});
        }}>
          {(["hourly","daily","per_owner"] as const).map((key,i)=><label key={key}>
            {["Per hour","Per 24 hours","Same owner per 24 hours"][i]}
            <input required type="number" min="1" max="10000" name={key} defaultValue={report.limits[key]} />
          </label>)}
          <button disabled={busy} type="submit">Save limits</button>
        </form>
      </details>
      <details>
        <summary>Flagged and suspended accounts ({report.accounts.length})</summary>
        {report.accounts.length===0 && <p>No accounts need review.</p>}
        {report.accounts.map(account=><article key={account.user_id}>
          <strong>{account.name}</strong>
          <Controls account={account} busy={busy} save={save}/>
        </article>)}
      </details>
    </>}
    <section>
      <h2>Discovery enquiries</h2>
      {filters.sender && <button type="button" onClick={()=>setFilters({...filters,sender:"",page:0})}>Enquirer · {senderName} ×</button>}
      <form className={s.toolbar} onSubmit={event=>{event.preventDefault();setFilters({...filters,...range,q:draft,page:0});}}>
        <input type="search" aria-label="Search enquiries" placeholder="Search asset, enquirer or owner" maxLength={120} value={draft} onChange={e=>setDraft(e.target.value)}/>
        <AdminSelect aria-label="Enquiry status" value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value,page:0})}>
          <option value="">All statuses</option>
          {Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </AdminSelect>
        <label>Sent from (SAST)<input type="date" max={range.to} value={range.from} onChange={e=>setRange({...range,from:e.target.value})}/></label>
        <label>Sent through (SAST)<input type="date" min={range.from} value={range.to} onChange={e=>setRange({...range,to:e.target.value})}/></label>
        <button disabled={busy} type="submit">Search</button>
        <button type="button" onClick={()=>{
          setDraft(""); setRange({from:"",to:""}); setFilters({q:"",from:"",to:"",status:"",page:0,sender:""});
        }}>Clear all</button>
        <button disabled={busy} type="button" onClick={()=>refresh(v=>v+1)}>Refresh</button>
      </form>
      {!report && !error && <p>Loading enquiries…</p>}
      {report?.enquiries.length===0 && <p>No matching enquiries.</p>}
      {report?.enquiries.map(e=><article key={e.id}>
        <details>
          <summary>
            <span>{e.asset}<small>{date(e.created_at)}</small></span>
            <span>{e.name}<small>Enquirer · {e.volume} matching</small></span>
            <span>{e.owner}<small>Asset owner</small></span>
            <span>{statuses[e.status]||e.status}{e.responded && <small>{date(e.responded)}</small>}
              {(e.suspended_reason || e.flag_reason) && <mark>{e.suspended_reason?"Suspended":"Flagged"}</mark>}
            </span>
          </summary>
          <blockquote>{e.requester_message || "No message included."}</blockquote>
          <p>Across the matching dates and search, this account contacted <strong>{e.recipients}</strong> {e.recipients===1?"owner":"owners"}. This asset received <strong>{e.asset_volume}</strong> {e.asset_volume===1?"enquiry":"enquiries"}.</p>
          <button type="button" onClick={()=>{setDraft("");setSenderName(e.name);setFilters({...filters,sender:e.user_id,q:"",status:"",page:0});}}>Review account activity</button>
          <small>Owner ID {e.owner_user_id} · Enquiry ID {e.id}</small>
          <Controls account={e} busy={busy} save={save}/>
        </details>
      </article>)}
      {filteredCount > 0 && <ListPagination label="Enquiry pages" itemLabel="enquiry" pluralLabel="enquiries"
        itemCount={filteredCount} pageSize={25} page={filters.page + 1} pageCount={Math.ceil(filteredCount / 25)}
        disabled={busy} onPageChange={next => setFilters({...filters, page:next-1})} />}
    </section>
    {report && <details>
      <summary>Recent admin actions ({report.history.length})</summary>
      {report.history.map(a=><article key={a.id}><strong>{a.action} · {date(a.created_at)}</strong>
        <p>{a.reason}</p><small>Admin {a.actor_id}{a.subject_id && " · Account "+a.subject_id}</small></article>)}
    </details>}
  </div>;
}
