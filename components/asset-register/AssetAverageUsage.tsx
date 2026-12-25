'use client';
import {useEffect,useState} from 'react';
import type {MeasuredUsage} from '../../lib/average-usage-math';
import type {Plan,Suggestion} from '../../lib/usage-forecast';
import {OwnerForecast} from './UsageForecast';
import styles from './AssetAverageUsage.module.css';

type Usage={
  forecast?:{maintenance?:boolean;accepted?:{metric:string;daily:number};plan?:Plan;suggestions:Suggestion[]};
  reading?:number|null;baselineValue?:number|null;estimated?:boolean;measured?:MeasuredUsage;
  mode:string;enabled:boolean;metric:string;dailyUsage:number|null;workingDays:number[];
};

export default function AssetAverageUsage({assetId,onClose,onBack,onSeason}:{onSeason?:(open:boolean)=>void;assetId:string;onClose:()=>void;onBack:()=>void}){
  useEffect(()=>()=>onSeason?.(false),[onSeason]);
  const [usage,setUsage]=useState<Usage|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const endpoint=`/api/asset-register/${encodeURIComponent(assetId)}/average-usage`;
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async response=>{
      const data=await response.json();
      if(!response.ok) throw Error(data.error);
      setUsage(data);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[endpoint]);

  async function save(input:Record<string,unknown>){
    if(busy)return;
    setBusy(true);
    setError('');
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Could not save average usage.');
      if(input.action==='dismissForecast')setUsage(data);
      else {
        window.dispatchEvent(new CustomEvent('aim4price:asset-register-updated',{detail:{assetId}}));
        onClose();
      }
    }catch(e){setError(e instanceof Error?e.message:'Could not save.');}
    finally{setBusy(false);}
  }

  if(!usage)return <p role={error?'alert':'status'}>{error||'Loading average usage…'}</p>;
  if(!['hours','km','percentage'].includes(usage.metric))return null;
  const register=usage.mode==='average'&&usage.enabled;
  return <section className={styles.panel} aria-label="Average usage">
    <OwnerForecast onSeason={onSeason} used={usage.estimated?usage.baselineValue:usage.reading} metric={usage.metric} busy={busy} settings={usage.forecast} rate={usage.measured}
      register={register} back={onBack} save={save}
      meter={register && usage.dailyUsage && usage.forecast?.maintenance===undefined
        ? {metric:usage.metric,daily:usage.dailyUsage,days:usage.workingDays,until:''} : undefined}/>
    {error&&<p className={styles.error} role="alert">{error}</p>}
  </section>;
}
