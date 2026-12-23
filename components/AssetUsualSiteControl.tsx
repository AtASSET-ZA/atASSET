'use client';

import {type ReactNode,useEffect,useState} from 'react';
import {createPortal} from './WebsitePortal';
import LeadActionDialog from './leads/LeadActionDialog';
import choiceStyles from './asset-register/AssetChoiceCards.module.css';
import AssetSitePicker, {type SiteChoices} from './AssetSitePicker';
import AssetActionIcon from './asset-register/AssetActionIcon';
import styles from '../app/asset-register/page.module.css';

export default function AssetUsualSiteControl({assetTitle,endpoint,fixedLocation,pin,currentPin,cardIcon,onSaved,directClose}:{
  assetTitle?:string;
  directClose?:()=>void;
  currentPin?:string;
  cardIcon?:ReactNode;
  onSaved?:(site:string)=>void;
  endpoint:string; fixedLocation:boolean; pin?:string;
}) {
  const [context,setContext]=useState<SiteChoices|null>(null);
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setContext(null);setError('');
    void fetch(endpoint,{signal:controller.signal,cache:'no-store'}).then(async res=>{
      if (!res.ok) throw Error('Could not load the usual location.');
      const result=await res.json();
      if (!controller.signal.aborted) setContext(result);
    }).catch(cause=>{if (!controller.signal.aborted) setError(cause.message);});
    return ()=>controller.abort();
  },[endpoint,fixedLocation,pin,retry]);
  const fixed = context?.siteFixed==='yes';
  const site = context?.assetSite || (fixed && context?.savedSite) || '';
  if (directClose && (!context || notice)) {
    return createPortal(<LeadActionDialog title="Usual location" assetTitle="" onClose={directClose}
      footer={<button type="button" className={choiceStyles.back} onClick={directClose}>Back</button>}>
      <p role="status">{error || notice || 'Loading usual location…'}</p>
      {(notice || error) && <button type="button" className={choiceStyles.back} onClick={()=>{
        setNotice('');setContext(null);setRetry(n=>n+1);
      }}>Try again</button>}
    </LeadActionDialog>, document.body);
  }
  return <>
    {!directClose && <button type="button" className={cardIcon ? undefined : styles.assetSettingsOptionButton} data-location-action="base"
      disabled={!context && !error} onClick={()=>error ? setRetry(n=>n+1) : setOpen(true)}>
      {cardIcon ?? <AssetActionIcon action="location" className={styles.assetSettingsOptionIcon}/>}
      <span>
        <strong>Usual location</strong>
        <small data-saved-site={site && !error ? true : undefined} title={error ? undefined : site || undefined}>
          {error ? 'Retry loading location' : !context ? 'Loading…' : site || (fixed ? 'Site or address.' : cardIcon ? 'Where it’s kept overnight.' : 'Overnight storage.')}
        </small>
      </span>
    </button>}
    {notice && <p role="status">{notice}</p>}
    {(directClose || open) && context && <AssetSitePicker assetTitle={assetTitle} context={currentPin && !fixed ? {...context,savedSite:currentPin} : context} target="asset" value={site} onClose={directClose ?? (()=>setOpen(false))}
      onSave={async value=>{
        const response=await fetch(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({expected:context.assetSite,site:value})});
        const data=await response.json();
        if (!response.ok) {
          if (response.status===409) {setNotice(data.error || 'Location changed. Review the latest site.');setOpen(false);if (!directClose) setRetry(n=>n+1);}
          throw Error(data.error || 'Could not save the usual location.');
        }
        setContext(data);
        onSaved?.(data.assetSite);
        setNotice('Usual location saved. Current location and insurance records unchanged.');
      }}/>}
  </>;
}
