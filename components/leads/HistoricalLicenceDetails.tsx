'use client';
import {useId,useRef,useState,type ReactNode} from 'react';
import LeadPhotoViewerModal from '../LeadPhotoViewerModal';
import LicenceCardHeader from './LicenceCardHeader';
import LeadAssetCard from './LeadAssetCard';
import LeadAssetDetails from './LeadAssetDetails';
import FinanceAssetFacts from './FinanceAssetFacts';
import LicenceAssetFacts from './LicenceAssetFacts';
import FinanceCardHeader from './FinanceCardHeader';
import {licenceAssetViewFacts} from './LicenceAssetFacts';

import FinanceViewButton, {ViewSwitcher} from './FinanceViewButton';
import {savedDetail} from '../../lib/asset-display-details';
import {hasSharedAssetView, type FinanceView} from '../../lib/finance-summary';

type FinanceHeader = {
  amounts:Record<string,number>;headline?:string;
  photoCategory?:string; assetValue:number|null; classification:string; status:string; position:string;
  balanceAsAt:string; gap?:{field:string; caption:string};
};

export default function HistoricalLicenceDetails({title,photos,facts,finance,children}: {
  title:string; finance?:FinanceHeader; children?:ReactNode; photos:string[]; facts:[string,string|number][];
}) {
  const id=useId();
  const [selectedView,setView]=useState<FinanceView>('finance');
  const [included,setIncluded]=useState(true);
  const [expanded,setExpanded]=useState(false);
  const [index,setIndex]=useState(0);
  const [opened,setOpened]=useState<number|null>(null);
  const trigger=useRef<HTMLElement|null>(null);
  const assetViewAvailable=!finance || hasSharedAssetView(facts.filter(([,value])=>savedDetail(value)),photos.length>0 || finance.assetValue!==null);
  const view=expanded && assetViewAvailable ? selectedView : 'finance';
  const toggle=<>
    {expanded && assetViewAvailable && <ViewSwitcher specialist={finance ? 'Finance' : 'Licensing'} title={title} panelId={id} view={view} onChoose={setView}/>}
    <FinanceViewButton title={title} panelId={id} expanded={expanded} onToggle={()=>setExpanded(current=>!current)}/>
  </>;
  const body=expanded && <LeadAssetDetails id={id} view={view} title={title} photos={photos} photoIndex={Math.min(index,Math.max(0,photos.length-1))}
    ownerEmptyPhoto familyLabel={finance ? finance.photoCategory : "No shared photos"} onPhotoIndexChange={setIndex} onOpenPhoto={i=>{trigger.current=document.activeElement as HTMLElement;setOpened(i);}}
    accountingLayout={Boolean(finance)} photoDetailsLabel="Asset details" detailsLabel={finance ? "Finance details" : "Licensing details"}
    details={finance ? <FinanceAssetFacts included={included} amounts={finance.amounts} facts={facts} section="finance"/> : <LicenceAssetFacts facts={facts}/>}
    showGallery={photos.length>0} showPhotoCategory={Boolean(finance)} assetView={<FinanceAssetFacts included={included} amounts={finance?.amounts ?? {}} facts={finance ? facts : licenceAssetViewFacts(facts)} section="asset"/>}>{children}</LeadAssetDetails>;
  return <>
    {finance ? <LeadAssetCard registerLayout expanded={expanded} header={
      <FinanceCardHeader expanded={expanded} register view={view} included={included} onToggle={()=>setIncluded(current=>!current)} title={title} {...finance} value={finance.assetValue} actions={toggle} followUp={finance.gap?.caption}/>
    }>{body}</LeadAssetCard> : <LeadAssetCard registerLayout expanded={expanded} header={<LicenceCardHeader expanded={expanded} title={title} facts={facts} assetPrice={view==='asset' ? false : undefined} actions={toggle}/>}>{body}</LeadAssetCard>}
    {opened!==null && <LeadPhotoViewerModal assetKey={id} title={title} urls={photos} initialIndex={opened}
      onClose={()=>{setOpened(null);trigger.current?.focus();}}/>}
  </>;
}
