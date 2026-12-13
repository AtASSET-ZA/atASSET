'use client';
import {useLayoutEffect,useRef,type RefObject} from 'react';
import type {Answers} from '../lib/register-paperwork';
import type {SectionSummary} from './PaperworkSectionOverview';

// Only applicable controls rendered for this editor can be selected. Markers
// leave the existing grid intact, including composite date and money controls.
const candidates:Record<string,string[]>={
  'Agreement details':['financeType','financierName','settled','financeReferenceNumber'],
  'Agreement terms':['financeOriginalAmountExVat','facilityOriginal','financeInterestRatePercent','facilityRate','agreementStart','agreementEnd','financeTermMonths','balloonAmount'],
  Security:['pledged','securityPurpose','securityPurposeOther','securityAmountBasis','securityAmount'],
  Balance:['financeCurrentOutstandingExVat','balanceDate'],
  'Policy schedule':['listing','cover','agriculturalMotorLevel'],
  'Policy details':['insuranceInsurerName','insurancePolicyNumber','insuranceRenewalDate'],
  'Valuation, excess & premium':['liabilityLimit','basis'],
  'Group cover':['groupAllocation','assetGroupAmount','group'],
  'Sum insured':['scheduledAmount'],
  'Deregistration details':['deregistrationDate'],
  'Acquisition details':['acquisitionDate','acquisitionCost'],
  'Asset status':['disposition','inUse'],
  'Depreciation setup':['depreciates','start','method','methodOther'],
  'Depreciation terms':['life','depreciationRate','estimatedUnits','unitName','residual'],
  'Disposal details':['disposalDate','proceeds'],
  'Value in your accounts':['bookDate','carrying'],
};

export function usePaperworkGuidance(editor:RefObject<HTMLDivElement>,topic:string|undefined,
  detail:SectionSummary|undefined,answers:Answers,blocked:boolean) {
  const touched=useRef(false);
  const licence = topic==='Licence details' || topic==='Deregistration details' || topic==='license';
  // Let the next applicable field take over as the user fills in a section.
  const financeField=topic && ['Agreement details','Agreement terms','Security','Balance','Settlement','Security release'].includes(topic) ? detail?.field : undefined;
  const insuranceField=topic==='Insurance' || topic==='Policy schedule' || topic==='Policy details' || topic==='Group cover' || topic==='Valuation, excess & premium' ? detail?.field : undefined;
  useLayoutEffect(()=>{touched.current=false;},[topic,financeField,insuranceField]);
  useLayoutEffect(()=>{
    const root=editor.current;
    if (!root || blocked || !topic || touched.current || !detail ||
        (!detail.review && (detail.state==='complete' || detail.state==='optional'))) return;
    const fields=Array.from(root.querySelectorAll<HTMLElement>('template[data-question]'));
    const keys=detail.field ? [detail.field] : candidates[topic] || [];
    for (const key of keys) {
      const element=fields.find(marker=>marker.dataset.question===key)?.nextElementSibling;
      if (!element || element.tagName==='TEMPLATE') continue;
      const control=element.querySelector<HTMLElement>(key==='titleholder' ? 'input[aria-label=Titleholder]:enabled:not([readonly])' : 'input:enabled:not([type=hidden]),textarea:enabled,select:enabled') ||
        element.querySelector<HTMLElement>('button:enabled');
      if (!control || !control.getClientRects().length) continue;
      const value=control instanceof HTMLInputElement ? control.value : answers[key];
      if (!detail.field && value && !['unknown','Unknown','Unsure','To confirm'].includes(value)) continue;
      const stop=()=>{touched.current=!licence;delete control.dataset.guidance;};
      const show=()=>{control.dataset.guidance=detail.review?'review':'pending';};
      if (control===document.activeElement) stop();
      else show();
      if (licence) control.addEventListener('blur',show);
      control.addEventListener('focus',stop);
      control.addEventListener('pointerdown',stop);
      return ()=>{
        delete control.dataset.guidance;
        control.removeEventListener('blur',show);
        control.removeEventListener('focus',stop);
        control.removeEventListener('pointerdown',stop);
      };
    }
  });
}
