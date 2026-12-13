import {purchaseExVat} from './accounting-paperwork';
import type {Answers} from './register-paperwork';

// Keep the entered amount and VAT basis together. Register totals use a whole-rand net amount.
function sameRegisterAmount(net: string, live: string) {
  if (!net || !live) return net === live;
  return Number(net) === Number(live) || Math.round(Number(net)) === Number(live);
}

export function insuranceSchedule(saved: Answers, liveAmount: string | number | null | undefined, specs: Record<string,unknown> = {}): Answers {
  const live = liveAmount == null ? '' : String(liveAmount);
  const grouped = saved.listing === 'Under a group';
  let scheduledAmount = live;
  let vatBasis = live ? 'Excluding VAT' : '';
  if (typeof specs.insuredScheduleAmount === 'string') {
    const amount = specs.insuredScheduleAmount;
    const basis = String(specs.insuredScheduleVatBasis || '');
    if (/^(?:[0-9]{1,12}(?:\.[0-9]{1,2})?)?$/.test(amount) &&
        (!amount || ['Including VAT','Excluding VAT','No VAT','Unknown'].includes(basis)) &&
        sameRegisterAmount(scheduledAmountExVat(amount,basis),live)) {
      scheduledAmount = amount;
      vatBasis = basis;
    }
  } else if (saved.insuredValueExVat === undefined || sameRegisterAmount(saved.insuredValueExVat,live)) {
    scheduledAmount = (grouped && saved.assetGroupAmount) || (saved.scheduledAmount ?? live);
    vatBasis = saved.vatBasis || (scheduledAmount ? 'Excluding VAT' : '');
  }
  return grouped ? {scheduledAmount, vatBasis, assetGroupAmount:scheduledAmount} : {scheduledAmount, vatBasis};
}

export function insuredScheduleSpecs(specs: Record<string,unknown>, liveAmount: number | null) {
  const {scheduledAmount,vatBasis} = insuranceSchedule({},liveAmount,specs);
  return {insuredScheduleAmount:scheduledAmount,insuredScheduleVatBasis:vatBasis};
}

export function scheduledAmountExVat(amount: string, basis: string) {
  if (!amount || !['Including VAT', 'Excluding VAT', 'No VAT'].includes(basis)) return '';
  return basis === 'Including VAT' ? purchaseExVat(amount) : amount;
}

export function replacementGap(net:unknown,replacement:unknown) {
  if (net==null || net==='' || !(Number(net)>=0) || !(Number(replacement)>0)) return;
  const cents=Math.round(Number(replacement)*100)-Math.round(Number(net)*100);
  if (!Number.isSafeInteger(cents) || !cents) return;
  const amount=new Intl.NumberFormat('en-ZA',{maximumFractionDigits:2}).format(Math.abs(cents)/100);
  return 'Sum insured is R '+amount+(cents>0?' below':' above')+' replacement value (excl. VAT). Review cover.';
}

export function scheduleVatLabel(basis: string) {
  if (basis === 'Including VAT') return 'incl. VAT';
  if (basis === 'Excluding VAT') return 'excl. VAT';
  if (basis === 'No VAT') return 'no VAT';
  return 'VAT basis to confirm';
}
