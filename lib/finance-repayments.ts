export const repaymentFrequencies = ['Monthly','Weekly','Quarterly','Twice yearly','Annually','Seasonal','Other'] as const;
export type DatedPayment = {day:string; amount:string};
export function sameDatedBalance(a?:DatedPayment|null,b?:DatedPayment|null) {
  if (!a || !b) return !a && !b;
  return a.day===b.day && (a.amount===b.amount ||
    (financeMoney(a.amount) && financeMoney(b.amount) && Number(a.amount)===Number(b.amount)));
}
export type BalloonBasis = {purchasePrice:string; percent:string};
export function percentageBalloon({purchasePrice,percent}:BalloonBasis) {
  if (!financeMoney(purchasePrice) || !/^\d{1,3}(\.\d{1,2})?$/.test(percent) ||
      Number(percent)<=0 || Number(percent)>100) return '';
  // Work in cents and hundredths of a percent, rounding the final amount once.
  const cents=BigInt(Math.round(Number(purchasePrice)*100));
  const points=BigInt(Math.round(Number(percent)*100));
  const rounded=Number((cents*points+BigInt(5000))/BigInt(10000));
  return rounded>0 ? (rounded/100).toFixed(2) : '';
}
export function matchingBalloonBasis(value:unknown,amount:unknown):BalloonBasis | undefined {
  if (!value || typeof value!=='object' || !('percent' in value) || !('purchasePrice' in value) ||
      typeof value.percent!=='string' || typeof value.purchasePrice!=='string') return;
  const basis={percent:value.percent,purchasePrice:value.purchasePrice};
  const calculated=percentageBalloon(basis);
  if (calculated && Number(calculated)===Number(amount)) return basis;
}
export type RepaymentPlan = {
  balloonBasis?:BalloonBasis;
  revolving:boolean; frequency:string; instalment:string; due:string; dated:DatedPayment[]; description:string;
  original:string; start:string; end:string; term:string; rate:string; balloon:string; balloonDate:string;
};
export type RepaymentData = {
  plan:RepaymentPlan; statement:DatedPayment; agreed:DatedPayment | null; version:string;
  shared:boolean; needsFacility:boolean; firstDueConfirmed:boolean; automaticInstalment?:boolean;
};
export type RepaymentAction =
  | {kind:'schedule'; plan:RepaymentPlan; automaticInstalment?:boolean}
  | {kind:'statement'; statement:DatedPayment}
  | ({kind:'agree'} & DatedPayment)
  | ({kind:'clearAgreement'} & DatedPayment);

export function localFinanceDay(now=new Date()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function financeDay(value:unknown):value is string {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value;
}
export function financeMoney(value:unknown):value is string {
  return typeof value==='string' && /^\d{1,12}(\.\d{1,2})?$/.test(value);
}
export function settlementDateIssue(day?:string, start?:string, today=localFinanceDay()) {
  if (!day) return '';
  if (!financeDay(day)) return 'Enter a valid settlement date.';
  if (day>today) return 'Settlement date cannot be in the future.';
  if (financeDay(start) && day<start) return 'Settlement predates the agreement';
  return '';
}

type SettlementDates = {settled?:string; agreementStart?:string};
export function settlementChangeIssue(previous:SettlementDates,next:SettlementDates) {
  // Existing inconsistencies should not block unrelated paperwork updates.
  if (previous.settled===next.settled && previous.agreementStart===next.agreementStart) return '';
  return settlementDateIssue(next.settled,next.agreementStart);
}

export function statementDateMinimum(previousDay:string, start?:string, today=localFinanceDay()) {
  // An old future-dated entry must not prevent correcting the record.
  const previous=financeDay(previousDay) && previousDay<=today ? previousDay : '';
  return financeDay(start) && start>previous ? start : previous;
}

export function statementDateIssue(day:unknown, previousDay:string, today=localFinanceDay(), start?:string) {
  const minimum=statementDateMinimum(previousDay,start,today);
  if (minimum>today) return 'The agreement has not started yet.';
  if (minimum && (!financeDay(day) || day<minimum))
    return 'Use a statement dated on or after '+formatFinanceDate(minimum)+(minimum===start ? ' (agreement start).' : '.');
  if (!financeDay(day) || day>today) return 'Enter a valid statement date up to today.';
  return '';
}
export type FacilityStatementRevision = {before:string; after:string};
export function rand(value:string) {
  const [integer,fraction]=Number(value).toFixed(2).split('.');
  return 'R '+integer.replace(/\B(?=(\d{3})+(?!\d))/g,' ')+(fraction==='00' ? '' : '.'+fraction);
}
export function isDated(frequency:string) { return frequency==='Seasonal' || frequency==='Other'; }
const dayMs=86400000;
const months:Record<string,number>={Monthly:1,Quarterly:3,'Twice yearly':6,Annually:12};
function advanceMonths(anchor:number,count:number) {
  const d=new Date(anchor);
  const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+count+1,0));
  return Date.UTC(end.getUTCFullYear(),end.getUTCMonth(),Math.min(d.getUTCDate(),end.getUTCDate()));
}
function regularDue(anchor:number,frequency:string,index:number) {
  return frequency==='Weekly' ? anchor+index*7*dayMs : advanceMonths(anchor,index*months[frequency]);
}
function firstIndex(anchor:number,frequency:string,from:number) {
  const longestPeriod=frequency==='Weekly' ? 7 : 31*months[frequency];
  return Math.max(0,Math.floor((from-anchor)/(longestPeriod*dayMs)));
}
export function nextScheduledDay(p:RepaymentPlan,on:string) {
  if (p.revolving || !financeDay(on)) return '';
  const end=p.end || agreementEndFromTerm(p.start,p.term);
  if (end && (!financeDay(end) || on>end)) return '';
  if (isDated(p.frequency)) return p.dated.map(row=>row.day)
    .filter(day=>financeDay(day) && day>=on && (!p.start || day>=p.start) && (!end || day<=end)).sort()[0] || '';
  if (!financeDay(p.due) || (p.start && p.due<p.start) || !(p.frequency==='Weekly' || Object.hasOwn(months,p.frequency))) return '';
  const first=Date.parse(p.due),target=Date.parse(on);
  let i=firstIndex(first,p.frequency,target);
  let due=regularDue(first,p.frequency,i);
  while (due<target) due=regularDue(first,p.frequency,++i);
  const day=new Date(due).toISOString().slice(0,10);
  return end && day>end ? '' : day;
}
// Keep partial schedules saveable. A conflicting maturity needs review
// before the term can be used for a projection.
export function projectionIssue(p:RepaymentPlan) {
  if (p.balloonDate && !Number(p.balloon)) return 'Confirm the balloon amount.';
  const maturity=agreementEndFromTerm(p.start,p.term);
  const end=p.end || maturity;
  if (end && p.balloonDate && p.balloonDate>end) return 'The balloon payment falls after the agreement ends.';
  if (end && !isDated(p.frequency) && p.due && p.due>end) return 'The first repayment falls after the agreement ends.';
  if (isDated(p.frequency) && p.dated.some(r=>(p.start && r.day<p.start) || (end && r.day>end)))
    return 'Check repayments outside the agreement dates.';
  if (p.end && maturity && maturity.slice(0,7)!==p.end.slice(0,7))
    return 'The agreement end month differs from the repayment term.';
  return '';
}

export function scheduleIssue(p:RepaymentPlan) {
  if (!p || typeof p!=='object' || typeof p.revolving!=='boolean' || typeof p.description!=='string' || p.description.length>2000 ||
    !Array.isArray(p.dated) || p.dated.length>240) return 'Review the repayment schedule.';
  if (p.frequency!=='' && !repaymentFrequencies.some(f=>f===p.frequency)) return 'Choose a repayment frequency.';
  if (typeof p.rate!=='string' || (p.rate!=='' && !/^\d{1,4}(\.\d{1,4})?$/.test(p.rate)) || typeof p.term!=='string') return 'Check the interest rate and agreement term.';
  for (const value of [p.original,p.instalment,p.balloon]) if (value!=='' && !financeMoney(value)) return 'Enter a valid amount or interest rate.';
  if (Number(p.rate)>1000 || p.term!=='' && (!/^\d{1,4}$/.test(p.term) || Number(p.term)>1200)) return 'Check the interest rate and agreement term.';
  for (const d of [p.start,p.end,p.due,p.balloonDate]) if (d!=='' && !financeDay(d)) return 'Enter a valid agreement or payment date.';
  if (p.end && p.start && p.end<p.start) return 'Agreement end must be on or after the start date.';
  if (p.due && !isDated(p.frequency) && p.start && p.due<p.start) return 'The first payment is before the agreement start date.';
  if (p.balloonDate && ((p.start && p.balloonDate<p.start) || (p.end && p.balloonDate>p.end))) return 'Choose a balloon date within the agreement.';
  if (p.dated.some(row=>!row || !financeDay(row.day) || !financeMoney(row.amount) || Number(row.amount)<=0)) return 'Enter a date and amount for every scheduled payment.';
  if (new Set(p.dated.map(row=>row.day)).size!==p.dated.length) return 'Combine payments due on the same day.';
  return '';
}

export function suggestedFirstDue(start:string,frequency:string) {
  if (!financeDay(start) || !(frequency==='Weekly' || Object.hasOwn(months,frequency))) return '';
  return new Date(regularDue(Date.parse(start),frequency,1)).toISOString().slice(0,10);
}

function loanLedger(original:string,rate:string,from:number) {
  let principal=Math.round(Number(original)*100), interest=0, previous=from;
  function accrue(time:number) {
    interest+=principal*(Number(rate)/100)*((time-previous)/dayMs)/365;
    previous=time;
  }
  return {
    pay(time:number,payment:number) {
      accrue(time);
      const applied=Math.min(payment,Math.round(interest));
      interest=Math.round(interest)-applied;
      principal=Math.max(0,principal-(payment-applied));
    },
    principal() { return principal; },
    balance(time:number) {
      accrue(time);
      return principal+Math.round(interest);
    },
  };
}

// Find the smallest level payment in cents that clears the scheduled balance.
export function calculatedInstalment(p:RepaymentPlan):string {
  if (p.revolving || projectionIssue(p) || !suggestedFirstDue(p.start,p.frequency) || !financeDay(p.due) ||
      !p.rate || !Number(p.original) || scheduleIssue(p)) return '';
  const start=Date.parse(p.start), first=Date.parse(p.due);
  const end=p.end ? Date.parse(p.end) : advanceMonths(start,Number(p.term));
  if (end<=start || first>end || end-start>36600*dayMs) return '';
  const events=new Map<number,boolean>();
  for (let i=0,day=first;day<=end;day=regularDue(first,p.frequency,++i)) events.set(day,true);
  const balloon=Math.round(Number(p.balloon)*100);
  const final=p.balloonDate ? Date.parse(p.balloonDate) : end;
  if (balloon && final>end) return '';
  if (balloon && !events.has(final)) events.set(final,false);
  const dates=[...events].sort(([a],[b])=>a-b);
  function remaining(cents:number) {
    const ledger=loanLedger(p.original,p.rate,start);
    for (const [day,regular] of dates) ledger.pay(day,(regular ? cents : 0)+(day===final ? balloon : 0));
    return ledger.balance(end);
  }
  if (remaining(0)<=0) return '';
  let low=1, high=Math.min(99999999999999,loanLedger(p.original,p.rate,start).balance(end)+1);
  if (remaining(high)>0) return '';
  while (low<high) {
    const mid=Math.floor((low+high)/2);
    if (remaining(mid)>0) low=mid+1;
    else high=mid;
  }
  return (low/100).toFixed(2);
}

export function agreementEndFromTerm(start:string,term:string) {
  if (!financeDay(start) || !/^[1-9]\d{0,3}$/.test(term) || Number(term)>1200) return '';
  return new Date(advanceMonths(Date.parse(start),Number(term))).toISOString().slice(0,10);
}

export function formatFinanceDate(day:string) {
  return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(day));
}

export function balloonDetails(plan:RepaymentPlan) {
  if (!Number(plan.balloon)) return {value:plan.balloon ? 'No balloon' : 'Assumes no balloon',basis:'',due:''};
  const due=plan.balloonDate || plan.end || agreementEndFromTerm(plan.start,plan.term);
  const basis=matchingBalloonBasis(plan.balloonBasis,plan.balloon);
  return {value:rand(plan.balloon),basis:basis ? basis.percent+'% of '+rand(basis.purchasePrice)+' excl. VAT' : '',
    due:financeDay(due) ? 'Due '+formatFinanceDate(due) : ''};
}
export function balloonSummary(plan:RepaymentPlan) {
  const {value,basis,due}=balloonDetails(plan);
  return [value,basis,due].filter(Boolean).join(' · ');
}

export function monthlyInstalmentProposal(plan:RepaymentPlan) {
  // A date preview follows the explicit maturity when editing the start.
  // Do not propose accepting it until the recorded term also agrees.
  return instalmentProposal(plan.end && projectionIssue(plan) ? {...plan,term:''} : plan,'Monthly');
}

export function instalmentProposal(plan:RepaymentPlan,frequency=plan.frequency || 'Monthly') {
  const end=plan.end || agreementEndFromTerm(plan.start,plan.term);
  const useSavedDue=plan.frequency===frequency && financeDay(plan.due) && plan.due>=plan.start && plan.due<=end;
  const due=useSavedDue ? plan.due : suggestedFirstDue(plan.start,frequency);
  const regular={...plan,frequency,due,instalment:''};
  const instalment=calculatedInstalment(regular);
  return instalment ? {...regular,instalment} : null;
}

export function monthlyInstalmentToReview(data:RepaymentData) {
  if (projectionIssue({...data.plan,due:''}) || data.plan.revolving || (data.plan.frequency && data.plan.frequency!=='Monthly')) return null;
  const proposal=monthlyInstalmentProposal(data.plan);
  if (!proposal || (data.firstDueConfirmed && data.plan.due===proposal.due && Number(data.plan.instalment)===Number(proposal.instalment))) return null;
  return proposal;
}

// Count scheduled instalments after the selected day. A separate balloon is not an instalment.
export function remainingInstalments(plan:RepaymentPlan, day:string) {
  if (!financeDay(day) || plan.revolving || scheduleIssue(plan) || projectionIssue(plan)) return;
  if (isDated(plan.frequency)) return plan.dated.filter(r=>r.day>day).length;
  const end=plan.end || agreementEndFromTerm(plan.start,plan.term);
  if (!financeDay(end) || !financeDay(plan.due) || !plan.frequency || !Number(plan.instalment)) return;
  const anchor=Date.parse(plan.due), from=Date.parse(day), last=Date.parse(end);
  if (last-anchor>36600*dayMs) return;
  let count=0;
  for (let i=firstIndex(anchor,plan.frequency,from); ; i++) {
    const due=regularDue(anchor,plan.frequency,i);
    if (due>last) return count;
    if (due>from) count++;
  }
}

type Result = {amount:string; source:string; split?:{capital:string;interest:string}} | {issue:string};
export function estimateBalance(data:Pick<RepaymentData,'plan'|'statement'|'firstDueConfirmed'>,asAt:string,showSplit=false):Result {
  const p=data.plan;
  if (p.revolving) return {issue:'Use a lender statement for a revolving facility or overdraft.'};
  if (!financeDay(asAt)) return {issue:'Choose a valid balance date.'};
  const problem=scheduleIssue(p);
  if (problem) return {issue:problem};
  const conflict=projectionIssue(p);
  if (conflict) return {issue:conflict};
  const statement=data.statement;
  // Partially captured statements must never replace the loan schedule.
  const useStatement=financeDay(statement.day) && financeMoney(statement.amount);
  if (useStatement && p.start && statement.day<p.start)
    return {issue:'The statement predates the agreement. Check the start date or update the statement.'};
  const base=useStatement ? statement : {day:p.start,amount:p.original};
  if (!financeDay(base.day) || !financeMoney(base.amount)) return {issue:'Enter a dated lender statement or the original loan amount and start date.'};
  const source=(useStatement ? 'Lender statement' : 'Original loan')+' · '+base.day;
  if (asAt<base.day) return {issue:'Choose a date on or after '+base.day+'.'};
  if ((asAt===base.day && (useStatement || p.due!==base.day && !p.dated.some(row=>row.day===base.day) && p.balloonDate!==base.day)) || Number(base.amount)===0) return {amount:Number(base.amount).toFixed(2),source};
  if (!p.rate) return {issue:'Enter the annual interest rate. Use 0 for an interest-free agreement.'};
  if (!p.frequency) return {issue:'Choose how often repayments are due.'};
  const from=Date.parse(base.day), to=Date.parse(asAt);
  if (to-from>36600*dayMs) return {issue:'Enter a more recent statement balance.'};
  const maturity=p.end ? Date.parse(p.end) : p.start && Number(p.term)>0 ? advanceMonths(Date.parse(p.start),Number(p.term)) : Infinity;
  if (to>maturity) return {issue:'The agreement has reached its end date. Enter the latest lender statement.'};
  const payments=new Map<number,number>();
  function add(time:number,amount:string) {
    if ((time>from || !useStatement && time===from) && time<=to) payments.set(time,(payments.get(time) || 0)+Math.round(Number(amount)*100));
  }
  if (isDated(p.frequency)) {
    const last=p.dated.reduce((latest,row)=>row.day>latest ? row.day : latest,'');
    if (!last || asAt>last) return {issue:'Enter dated repayments through the balance date, or record a newer statement.'};
    for (const row of p.dated) add(Date.parse(row.day),row.amount);
  } else {
    if (!p.due || !p.instalment || Number(p.instalment)<=0) return {issue:'Enter the instalment amount and its first due date.'};
    const first=Date.parse(p.due);
    const due=(index:number)=>regularDue(first,p.frequency,index);
    if (!data.firstDueConfirmed && due(-1)>from) return {issue:'Confirm the first payment date or enter a more recent lender statement.'};
    let i=firstIndex(first,p.frequency,from);
    for (let time=due(i);time<=to;time=due(++i)) add(time,p.instalment);
  }
  if (Number(p.balloon)>0) {
    const final=p.balloonDate ? Date.parse(p.balloonDate) : maturity;
    if (!Number.isFinite(final)) return {issue:'Enter the due date for the final balloon payment.'};
    add(final,p.balloon);
  }
  // Interest accrues on principal only. Each payment covers accrued interest first.
  const ledger=loanLedger(base.amount,p.rate,from);
  for (const [time,payment] of [...payments].sort(([a],[b])=>a-b)) ledger.pay(time,payment);
  const total=ledger.balance(to);
  if (!Number.isSafeInteger(total) || total>99999999999999) return {issue:'Check the agreement figures or enter a newer statement.'};
  const result:Result={amount:(total/100).toFixed(2),source};
  // A statement does not disclose the split of its opening balance.
  if (showSplit && !useStatement) result.split={capital:(ledger.principal()/100).toFixed(2),interest:((total-ledger.principal())/100).toFixed(2)};
  return result;
}

export type PaymentEdits=Partial<Pick<RepaymentPlan,'frequency'|'due'|'dated'|'instalment'|'revolving'|'description'|'balloonDate'|'term'>>;
export function resolvePayments(data:Pick<RepaymentData,'plan'|'automaticInstalment'>,edits:PaymentEdits) {
  const plan={...data.plan,...edits,frequency:edits.frequency || data.plan.frequency || 'Monthly'};
  const proposal=instalmentProposal(plan);
  const automatic=edits.instalment===undefined ? !!data.automaticInstalment || !plan.instalment : !edits.instalment;
  if (automatic) plan.instalment=proposal?.instalment || '';
  if (proposal) plan.due=proposal.due;
  return {plan,automatic,proposal};
}

export function repaymentTermsEstimate(data:Pick<RepaymentData,'plan'|'automaticInstalment'|'statement'|'firstDueConfirmed'>,day:string) {
  const {plan,proposal}=resolvePayments(data,{});
  const inputs={...data,plan,firstDueConfirmed:data.firstDueConfirmed || !!proposal};
  const balance=estimateBalance(inputs,day,true);
  // On the statement date keep the original schedule available for comparison.
  // Subsequent projections start from the lender's updated balance.
  const scheduled=data.statement.day===day && financeMoney(data.statement.amount)
    ? estimateBalance({...inputs,statement:{day:'',amount:''}},day) : undefined;
  return {plan,proposal,balance,scheduled};
}
