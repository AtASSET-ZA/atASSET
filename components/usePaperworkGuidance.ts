'use client';
import {useEffect,useLayoutEffect,useRef,type RefObject} from 'react';
import {pulseRegisterField} from './asset-register/RegisterFieldPulse';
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
  useLayoutEffect(()=>{
    const root=editor.current;
    if (!root || blocked || !topic || !detail ||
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
      const stop=()=>{delete control.dataset.guidance;};
      const show=()=>{control.dataset.guidance=detail.review?'review':'pending';};
      if (control===document.activeElement) stop();
      else show();
      control.addEventListener('blur',show);
      control.addEventListener('focus',stop);
      return ()=>{
        delete control.dataset.guidance;
        control.removeEventListener('blur',show);
        control.removeEventListener('focus',stop);
      };
    }
  });
}

// Wait for the authorised record and heading focus. A conditional field that
// disappeared since the share was opened must not redirect to another input.
export function useSharedPaperworkShortcut(editor:RefObject<HTMLDivElement>,field:string|undefined,ready:boolean) {
  const opened=useRef(false);
  useEffect(()=>{
    if (!field || !ready || opened.current) return;
    const frame=requestAnimationFrame(()=>{
      opened.current=true;
      const root=editor.current;
      if (!root) return;
      const markers=Array.from(root.querySelectorAll<HTMLElement>('template[data-question]'));
      const question=(key:string)=>markers.find(marker=>marker.dataset.question===key)?.nextElementSibling;
      const row=field==='vatBasis' ? question('scheduledAmount') ?? question('assetGroupAmount') : question(field) ?? (field==='financeMonthlyPaymentExVat' ? question('scheduledInstalment')
        : field==='scheduledInstalment' ? question('financeMonthlyPaymentExVat') : undefined);
      const control=field==='vatBasis' ? row?.querySelector<HTMLElement>('button[role=switch]:enabled')
        : row?.querySelector<HTMLElement>('input:enabled:not([type=hidden],[type=checkbox],[readonly]),textarea:enabled,select:enabled')
        ?? row?.querySelector<HTMLElement>('button:enabled,input[type=checkbox]:enabled');
      if (!control?.getClientRects().length) return;
      control.focus({preventScroll:true});
      control.scrollIntoView({block:'nearest'});
      pulseRegisterField(control);
    });
    return ()=>cancelAnimationFrame(frame);
  },[editor,field,ready]);
}
