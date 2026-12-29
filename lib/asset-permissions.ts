import type { Audience } from './register-paperwork';

/** Stored on a link. Absence identifies a link using the original access model. */
export type PermissionSelection = { view: string[]; update: string[]; invoiceOnly?: boolean };
// General links with a permission grid use Dealer permissions on the card.
// Resolve the same audience for their report, without upgrading legacy links.
export function sharedAssetAudience(details?:{audience?:Audience;permissionSelection?:PermissionSelection}|null) {
  return details?.permissionSelection && (!details.audience || details.audience==='Owner')
    ? 'Dealer' : details?.audience;
}

export type PermissionRow = { key: string; label: string; description: string; readOnly?: boolean };

const category = (key:string, label:string, description:string, readOnly=false):PermissionRow =>
  ({key,label,description,...(readOnly ? {readOnly:true} : {})});

const categories:Partial<Record<Audience,PermissionRow[]>> = {
  Insurer: [
    category('valuation','Asset valuation','Current and replacement values',true),
    category('policy','Policy details & cover','Insurer, policy number and renewal date'),
    category('insured','Sum insured & excess','Insured amounts and excesses'),
    category('premiums','Insurance premiums','Asset and policy premiums'),
    category('claims','Claims history','Recorded claims and notes'),
    category('documents','Asset documents','Only the files you select'),
  ],
  Financier: [
    category('agreement','Agreement & repayments','Financier, terms and instalments'),
    category('balance','Balance & settlement','Statement balance and settlement date'),
    category('security','Security & pledges','Secured amount, holder and release'),
    category('collateral','Insurance & licence status','Cover, values and licence status',true),
    category('documents','Asset documents','Only the files you select'),
  ],
  Accountant: [
    category('purchase','Purchase details & cost','Supplier, purchase date and cost'),
    category('classification','Asset classification','Asset class and accounting treatment'),
    category('books','Depreciation & book value','Method, useful life and recorded figures'),
    category('disposal','Disposal details','Disposal date, proceeds and reference'),
    category('documents','Asset documents','Only the files you select'),
  ],
  'Licence renewal partner': [
    category('registration','Registration details','Registration and engine numbers'),
    category('ownership','Owner & titleholder','Registered owner and titleholder'),
    category('licence','Licence status & expiry','Status, expiry and renewal'),
    category('documents','Asset documents','Only the files you select'),
  ],
  Dealer: [
    category('usage','Usage & condition','Usage readings and asset condition'),
    category('values','Asset & replacement values','Market, current and replacement prices'),
    category('maintenance','Maintenance & problems','Service history, schedules and problems'),
    category('parts','Parts & components','View saved parts. Updates apply only to parts this account adds.'),
    category('costs','Costs & cost history','Recorded expenses and ownership costs'),
    category('documents','Asset documents','Only the files you select'),
  ],
};

export function permissionRows(audience?:Audience):PermissionRow[] {
  return [
    ...(audience && categories[audience] || categories.Dealer!),
    category('identity','Asset identification',audience==='Licence renewal partner' || audience==='Dealer'
      ? 'Serial number and VIN' : 'Serial number, VIN and registration'),
    category('photos','Photos','Selected asset photos'),
    category('location','Asset location','Usual storage location'),
  ];
}

export function defaultSelection(audience?:Audience):PermissionSelection {
  return {view:permissionRows(audience).map(r=>r.key).filter(k=>k!=='valuation' && k!=='claims' && k!=='costs'),update:[]};
}

export function canView(selection: PermissionSelection|undefined,key:string):boolean {
  // A legacy cover grant never explicitly selected claims, their notes or files.
  if (selection === undefined) return key !== 'claims';
  return Array.isArray(selection?.view) && selection.view.includes(key);
}

export function canUpdate(selection: PermissionSelection|undefined,key:string):boolean {
  return canView(selection,key) && (selection === undefined ||
    (Array.isArray(selection?.update) && selection.update.includes(key)));
}

export function togglePermission(selection:PermissionSelection, audience:Audience|undefined,
  column:'view'|'update', key:string):PermissionSelection {
  const rows=permissionRows(audience);
  const keys=rows.filter(row=>(key==='all' || row.key===key) && (column==='view' || !row.readOnly)).map(row=>row.key);
  const checked=keys.every(id=>selection[column].includes(id));
  const next={view:new Set(selection.view),update:new Set(selection.update)};
  for(const id of keys) {
    if(checked) {
      next[column].delete(id);
      if(column==='view') next.update.delete(id);
    } else {
      next.view.add(id);
      if(column==='update') next.update.add(id);
    }
  }
  return {view:[...next.view],update:[...next.update],
    ...(next.update.has('costs') && typeof selection.invoiceOnly==='boolean' ? {invoiceOnly:selection.invoiceOnly} : {})};
}

/** Accept only this audience's categories. A permission cannot be increased by a contradictory request. */
export function parsePermissionSelection(input:unknown, audience:Audience|undefined, updating:boolean):PermissionSelection {
  const value=input as Partial<PermissionSelection>|null;
  const rows=permissionRows(audience);
  if(!value || !Array.isArray(value.view) || !Array.isArray(value.update) ||
    value.view.some(key=>!rows.some(r=>r.key===key)) ||
    value.update.some(key=>!updating || !value.view!.includes(key) || !rows.some(r=>r.key===key && !r.readOnly))) {
    throw new Error('Check the selected sharing permissions.');
  }
  return {
    ...(value.update.includes('costs') && typeof value.invoiceOnly==='boolean' ? {invoiceOnly:value.invoiceOnly} : {}),
    view:rows.filter(r=>value.view!.includes(r.key)).map(r=>r.key),
    update:rows.filter(r=>value.update!.includes(r.key)).map(r=>r.key),
  };
}

export function splitSharedFiles(keys:string[]) {
  return {
    documentIds:keys.filter(id=>!id.startsWith('claim:')),
    claimFileIds:keys.filter(id=>id.startsWith('claim:')).map(id=>id.slice(6)),
  };
}
