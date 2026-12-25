import {outstandingClaimStatuses} from './insurance-claims';
import {groupLimitMetric,premiumMetric} from './insurance-summary';
import {canView, type PermissionSelection} from './asset-permissions';
import {projectSharedRows} from './scoped-audience-report';
import {insurancePolicyKey} from './insurance-policy-key';
import {readPolicyPremiums} from './insurance-policy-premiums';
import {insuranceGroupScope} from './insurance-group-scope';
import {accountantIdentityFacts} from './accountant-card';
import {recordOpeningDepreciation} from './accounting-summary';
import {assetPhotoCategory} from './asset-display-details';
import {coverTerms} from './insurance-cover-terms';
import {liveFinanceAnswers} from './register-paperwork-live';
import {markFacility} from './summary-target';
import {facilityReportSchedule,individualBalanceEstimate,individualNextPayment} from './finance-repayments-db';
import {financierCollateral} from './financier-collateral';
import {sharesFinanceNote} from './financier-permissions';
import {financialPeriod} from './register-financial-period';
import {ensureAssetRegisterTables} from './asset-registers';
import {recordSummaryRows} from './partner-summary';
import {paperworkDate,reportDay} from './paperwork-date';
import {financeSummaryRows,type FacilityBalance} from './finance-summary';
import { getAssetRegisterItemsByRefs } from './asset-register-db';
import {dealerSummaryRows,excludeDealerValue,markDealerRegister} from './dealer-summary';
import {dealerValuationExtras} from './dealer-asset-details';
import {dealerServiceFacts,attachUpcomingMaintenanceAlertsToAssets} from './asset-maintenance';
import {attachOpenIssueNoteStatusToAssets} from './asset-issue-notes';
import type {ExternalSharePermissions} from './external-share-permissions';
import {eligibleShareDocuments} from './register-share-documents';
import {listFinanceAgreements,type FinanceAgreementRecord} from './accounting-collaboration';
import { licenceSummaryRows } from './licence-summary';
import { getDb } from './db';
import { assetOwnership } from './shared-ownership';
import { audienceRow, audienceSummary, specialistSection } from './register-audience-report';
import {ownerAssetDetails, ownerOverview} from './register-owner-report';
import type {ReportTopic,ReportRow} from './register-audience-report';
import {financeFigureField,paperworkFields,type Answers,type Audience,type PaperworkSection} from './register-paperwork';

export async function accountingDisposals(owner:string,registerIds:string[],date:string) {
  await ensureAssetRegisterTables();
  const registers=await getDb().query('SELECT id,financial_year_end FROM asset_registers WHERE user_id=$1 AND id=ANY($2::uuid[])',[owner,registerIds]);
  const periods=registers.rows.map(row=>({id:row.id,start:financialPeriod(date,row.financial_year_end).start}));
  // The register page supplies today's active IDs. Bring back both period
  // disposals and assets that were still held on the chosen reporting date.
  // A future sale alone does not prove ownership at the earlier date.
  const result=await getDb().query(`SELECT DISTINCT e.asset_register_item_id AS id
    FROM asset_lifecycle_events e JOIN asset_register_items a ON a.id=e.asset_register_item_id AND a.user_id=e.owner_user_id
    JOIN jsonb_to_recordset($2::jsonb) AS p(id uuid,start date) ON p.id=e.register_id
    WHERE e.owner_user_id=$1 AND a.lifecycle_state IN ('disposed','transfer_pending') AND e.event_type='disposed'
      AND ((e.effective_date BETWEEN p.start AND $3::date
            AND e.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg'))
        OR (e.effective_date > $3::date AND COALESCE((
          SELECT entry.effective_date <= $3::date
          FROM asset_lifecycle_events entry
          WHERE entry.owner_user_id=e.owner_user_id AND entry.asset_register_item_id=e.asset_register_item_id
            AND entry.event_type IN ('acquired','existing_added')
            AND entry.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
          ORDER BY entry.created_at DESC,entry.effective_date DESC LIMIT 1
        ), (to_jsonb(a)->>'created_at')::timestamptz < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg'))))
    ORDER BY id`,[owner,JSON.stringify(periods),date]);
  return getAssetRegisterItemsByRefs(result.rows.map(row=>({userId:owner,assetId:row.id})),'disposed');
}

export async function buildAudienceReport(owner:string,ids:string[],audience:Audience,date:string,scope?:{linkedDocuments?:boolean;permissionSelection?:PermissionSelection;includeInsuranceAssetValue?:boolean;disposed?:boolean;includeCardDetails?:boolean;permissions?:ExternalSharePermissions;includeGroupFigures?:boolean;includeFinanceFigures?:boolean;financeSharingVersion?:number;roleActions?:string[];documentIds?:string[];token:string;actorId?:string;sharedValues?:ReadonlyArray<{assetId?:string;valueExVat?:number|null;replacementPriceExVat?:number|null;sharesReplacementPrice?:boolean;photoUrls?:string[]}>}, ownerCards = false, extras?:Map<string,ReportRow>, disposedOwner = false) {
  // Owner cards reuse the live specialist projections, never a recipient's permission scope.
  if (ownerCards && (scope || !specialistSection[audience])) throw Error('Invalid owner card view.');
  const db = getDb();
  const assets = await getAssetRegisterItemsByRefs(ids.map(assetId => ({userId:owner,assetId})),scope ? (scope.disposed ? 'disposed' : true) : disposedOwner ? 'disposed' : ownerCards ? true : 'available');
  if (disposedOwner && !scope && !ownerCards && assets.length < ids.length) {
    const {transferredDisposals}=await import('./disposed-register');
    const {receiptReportItem}=await import('./disposed-receipt');
    const missing=new Set(ids);
    for (const item of assets) missing.delete(item.id);
    for (const receipt of await transferredDisposals(owner,null)) {
      if(missing.has(receipt.eventId)) assets.push(receiptReportItem(receipt,owner));
    }
  }
  if (assets.length !== ids.length) throw Error('Asset selection changed.');
  const registerIds=[...new Set(assets.flatMap(a=>a.registerId ? [a.registerId] : []))];
  const registers = new Map<string,{name:string;start:string;end:string}>();
  if(registerIds.length) {
    await ensureAssetRegisterTables();
    const result=await db.query('SELECT id,business_name,financial_year_end FROM asset_registers WHERE user_id=$1 AND id=ANY($2::uuid[]) ORDER BY business_name,id',[owner,registerIds]);
    for(const r of result.rows)registers.set(r.id,{name:r.business_name,...financialPeriod(date,r.financial_year_end)});
  }
  const businessName=[...new Set(Array.from(registers.values(),r=>r.name))].join(' · ');
  const historical=date < new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  const selection=scope?.permissionSelection;
  const visible=(key:string)=>canView(selection,key);
  const includeGroupFigures=!scope || scope.includeGroupFigures===true;
  const fullOwner = audience === 'Owner' && !scope;
  const section = specialistSection[audience];
  const paperwork: Record<PaperworkSection,Map<string,Answers>> = {
    finance:new Map(), accounting:new Map(), insurance:new Map(), license:new Map(),
  };
  const sections = fullOwner ? Object.keys(paperwork) : section ? [section] : [];
  const collateralActions=audience==='Financier' && visible('collateral') ? scope?.roleActions ?? [] : [];
  if (collateralActions.includes('showInsuranceStatus') || collateralActions.includes('showInsuredAmount')) sections.push('insurance');
  if (historical && collateralActions.includes('showLicenceStatus')) sections.push('license');
  if (sections.length) {
    const revisions = await db.query(`SELECT DISTINCT ON (asset_id,section) asset_id,section,answers
      FROM asset_paperwork_revisions WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) AND section=ANY($3::text[])
      AND recorded_at < (($4::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
      ORDER BY asset_id,section,id DESC`,[owner,ids,sections,date]);
    for (const row of revisions.rows) {
      const {bookDate,carrying,accumulated,carryingVat,accumulatedVat,...answers} = row.answers;
      if (row.section==='accounting' && answers.bookDraft==='Yes' && (!bookDate || bookDate<=date)) {
        answers.provisionalBookStatus='Draft';
        answers.provisionalDate=bookDate;
        answers.provisionalCarryingVat=carryingVat;
        answers.provisionalDepreciationVat=accumulatedVat;
        if (carrying) answers.provisionalCarrying=carrying;
        if (accumulated) answers.provisionalDepreciation=accumulated;
      }
      if (row.section==='insurance' && !includeGroupFigures) {
        delete answers.scheduleCoverLimits;
        if (answers.coverTerms) answers.coverTerms=JSON.stringify(coverTerms(answers.coverTerms).filter(term=>term.scope!=='Group'));
      }
      paperwork[row.section as PaperworkSection].set(row.asset_id,answers);
    }
  }
  const writeOffs=new Set<string>();
  const openingDepreciation = new Map<string,{amount:string;basis:string}>();
  if (audience === 'Accountant' || fullOwner) {
    const byAsset = paperwork.accounting;
    const figures = await db.query(`SELECT DISTINCT ON (asset_id) asset_id, amount::text, depreciation::text, day::text, carrying_vat_basis, depreciation_vat_basis FROM (
      SELECT asset_register_item_id AS asset_id, accounting_book_value AS amount, accumulated_depreciation AS depreciation,
        book_value_date AS day, created_at AS recorded, carrying_vat_basis, depreciation_vat_basis FROM asset_accounting_value_snapshots
        WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND book_value_date <= $3::date
      UNION ALL SELECT asset_register_item_id,carrying_value,accumulated_depreciation,as_at_date,updated_at,NULL,NULL FROM asset_accounting_values
        WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND as_at_date <= $3::date) f
      ORDER BY asset_id,day DESC,recorded DESC`,[owner,ids,date]);
    for (const row of figures.rows) byAsset.set(row.asset_id,{...byAsset.get(row.asset_id),carrying:row.amount,accumulated:row.depreciation,bookDate:row.day,carryingVat:row.carrying_vat_basis || '',accumulatedVat:row.depreciation_vat_basis || ''});
    // A change over the financial year requires an exact opening and closing
    // snapshot. Never substitute an estimate or assume an opening of zero.
    if (audience==='Accountant' && !ownerCards && !scope?.includeCardDetails && visible('books')) {
      const periods=assets.flatMap(asset=>{
        const figure=byAsset.get(asset.id);
        const register=registers.get(asset.registerId || '');
        return register && figure?.bookDate===date && figure.accumulated!=null
          ? [{id:asset.id,start:register.start}] : [];
      });
      if (periods.length) {
        const opening=await db.query(`SELECT DISTINCT ON (p.id) p.id, s.accumulated_depreciation::text AS amount,
            s.depreciation_vat_basis AS basis
          FROM asset_accounting_value_snapshots s
          JOIN jsonb_to_recordset($2::jsonb) AS p(id uuid,start date) ON p.id=s.asset_register_item_id
          WHERE s.owner_user_id=$1 AND s.book_value_date=p.start-1
          ORDER BY p.id,s.created_at DESC`,[owner,JSON.stringify(periods)]);
        for (const row of opening.rows) if (row.amount!=null) openingDepreciation.set(row.id,row);
      }
    }
    const disposals=await db.query(`SELECT DISTINCT ON (asset_register_item_id) asset_register_item_id, effective_date::text, amount_ex_vat::text, reason
      FROM asset_lifecycle_events WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[]) AND event_type='disposed' AND effective_date <= $3::date
      AND created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
      ORDER BY asset_register_item_id,effective_date DESC,created_at DESC`,[owner,ids,date]);
    if (disposedOwner) {
      for (const asset of assets) {
        const receipt = (asset as {disposal?:import('./disposal-summary').DisposalSummary}).disposal;
        if (!receipt || receipt.transferStatus !== 'claimed' || receipt.day > date) continue;
        byAsset.set(asset.id, {...byAsset.get(asset.id), disposition:'Disposed', disposalDate:receipt.day,
          proceeds:String(receipt.amount ?? ''), proceedsVat:receipt.amount == null ? '' : 'Excluding VAT'});
      }
    }
    for(const row of disposals.rows) {
      if(row.reason==='written_off')writeOffs.add(row.asset_register_item_id);
      const answers=byAsset.get(row.asset_register_item_id) ?? {};
      byAsset.set(row.asset_register_item_id,{...answers,disposition:'Disposed',disposalDate:row.effective_date,proceeds:answers.proceeds || row.amount_ex_vat,proceedsVat:answers.proceeds ? answers.proceedsVat : row.amount_ex_vat != null ? 'Excluding VAT' : ''});
    }
  }
  if (audience==='Accountant' || fullOwner) {
    // Prefer the latest correction known at the cutoff. For an asset bought
    // later, use only the fact that the purchase was after the report. Adding
    // an existing asset to the register is not evidence of a new purchase.
    const acquired = await db.query(`SELECT DISTINCT ON (asset_register_item_id) asset_register_item_id,
        CASE WHEN recorded THEN effective_date::text END AS effective_date,
        CASE WHEN recorded AND effective_date<=$3::date THEN amount_ex_vat::text END AS amount_ex_vat,
        NOT recorded AND event_type='acquired' AND effective_date>$3::date AS later_purchase
      FROM (
        SELECT asset_register_item_id,event_type,effective_date,amount_ex_vat,created_at,
          created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg') AS recorded
        FROM asset_lifecycle_events WHERE owner_user_id=$1 AND asset_register_item_id=ANY($2::uuid[])
          AND event_type IN ('acquired','existing_added')
      ) events
      ORDER BY asset_register_item_id,recorded DESC,created_at DESC,effective_date DESC`,[owner,ids,date]);
    for (const row of acquired.rows) {
      const data=paperwork.accounting;
      const saved=data.get(row.asset_register_item_id);
      if (row.effective_date) {
        data.set(row.asset_register_item_id,{...saved,acquisitionDate:row.effective_date,acquisitionCost:row.amount_ex_vat});
      } else if (row.later_purchase && !saved?.acquisitionDate && !saved?.bookDate && !saved?.disposalDate) {
        data.set(row.asset_register_item_id,{acquisitionAfterCutoff:'Yes'});
      }
    }
  }
  const records = new Map(assets.map(asset => [asset.id,asset]));
  function rowsFor(role: Audience) {
    const section = specialistSection[role];
    return ids.map(id => {
      const asset=records.get(id)!;
      const answers=section ? paperwork[section].get(id) ?? {} : {};
      const row=audienceRow(asset,role,answers,date,historical && Boolean(section));
      if (historical && section) row['Paperwork recorded by']=date;
      if (selection && section && role!=='Insurer' && !historical && visible('location') && asset.lastKnownLocationText) {
        row.Location=asset.lastKnownLocationText;
      }
      if (!historical && visible('identity') && (role==='Insurer' && (!scope || selection) || role==='Accountant' && selection)) {
        const registration=asset.licenseRegistrationNumber || asset.specsJson.licenseRegistrationNumber ||
          asset.specsJson.license_registration_number || asset.specsJson.registrationNumber || asset.specsJson.registration_number;
        if (registration) row.Registration=String(registration);
      }
      const register=registers.get(asset.registerId || '');
      if(register && registers.size>1)row.Register=register.name;
      if(register && role==='Accountant')Object.assign(row,{'Financial period start':register.start,'Financial year-end':register.end,'Reporting date':date});
      return row;
    });
  }
  const rows = rowsFor(audience);
  if (audience==='Financier' && collateralActions.length) {
    ids.forEach((id,index)=>Object.assign(rows[index],financierCollateral(records.get(id)!,paperwork.insurance.get(id) ?? {},
      paperwork.license.get(id) ?? {},collateralActions,date,historical)));
  }
  if (audience==='Insurer' && scope) {
    const shared=new Map(scope.sharedValues?.map(asset=>[asset.assetId,asset]));
    for(const [i,id] of ids.entries()) {
      const asset=shared.get(id);
      // Scoped comparisons must use the owner's displayed values. Withhold
      // the replacement before calculating discrepancies or exporting rows.
      if (selection) {
        const compare=!historical && (visible('insured') || visible('valuation')) && scope.includeInsuranceAssetValue===true;
        if (!compare || asset?.replacementPriceExVat==null) delete rows[i]['Replacement value excl. VAT'];
        else if (Object.hasOwn(rows[i],'Replacement value excl. VAT')) rows[i]['Replacement value excl. VAT']=asset.replacementPriceExVat;
        if (compare && asset?.valueExVat!=null) rows[i]['Asset valuation excl. VAT']=asset.valueExVat;
      } else if (scope.includeCardDetails && !historical && asset?.valueExVat!=null) {
        rows[i]['Asset valuation excl. VAT']=asset.valueExVat;
      }
    }
  }
  if (audience==='Financier' && scope && !historical) {
    const shared = new Map(scope.sharedValues?.map(asset=>[asset.assetId,asset]));
    for (const [i,id] of ids.entries()) {
      const asset=shared.get(id);
      if (asset?.valueExVat!=null) {
        rows[i]['Asset valuation excl. VAT']=asset.valueExVat;
        // The shared valuation may differ from the owner's current valuation.
        if (selection && 'Indicative loan-to-value %' in rows[i]) {
          if (asset.valueExVat>0) rows[i]['Indicative loan-to-value %']=Math.round(Number(rows[i]['Outstanding balance excl. VAT'])/asset.valueExVat*1000)/10;
          else delete rows[i]['Indicative loan-to-value %'];
        }
      }
      else for (const key of ['Asset valuation excl. VAT','Valuation date','Indicative loan-to-value %']) delete rows[i][key];
      if (asset?.replacementPriceExVat!=null) rows[i]['Replacement price excl. VAT']=asset.replacementPriceExVat;
      else if (!asset?.sharesReplacementPrice) delete rows[i]['Replacement price excl. VAT'];
      else rows[i]['Replacement price excl. VAT']='Not available';
    }
  }
  const financeRows = fullOwner ? rowsFor('Financier') : rows;
  if ((audience==='Financier' || fullOwner) && !historical) {
    const includeEstimates=audience==='Financier' && visible('agreement') && visible('balance') && scope?.includeFinanceFigures!==false;
    const showBalloonDate=audience==='Financier' && (!scope || (selection && visible('agreement') && scope.includeFinanceFigures!==false));
    const individual=ids.filter((id,index)=>financeRows[index].Status==='Financed' && financeRows[index]['Finance type']!=='Shared facility'
      && (includeEstimates || paperwork.finance.get(id)?.nextPayment || (showBalloonDate && Number(financeRows[index]['Balloon excl. VAT'])>0)));
    if (individual.length) {
      const schedules=await db.query(`SELECT DISTINCT ON (asset_id) asset_id,details FROM asset_finance_repayment_history
        WHERE owner_id=$1 AND asset_id=ANY($2::uuid[]) ORDER BY asset_id,id DESC`,[owner,individual]);
      const byAsset=new Map(schedules.rows.map(entry=>[entry.asset_id,entry.details]));
      const individualIds=new Set(individual);
      for (const [index,id] of ids.entries()) {
        if (!individualIds.has(id)) continue;
        const asset=records.get(id)!;
        const answers={...paperwork.finance.get(id),...liveFinanceAnswers(asset)};
        const schedule=byAsset.get(id) ?? {};
        if (answers.nextPayment) financeRows[index]['Next payment due']=individualNextPayment(answers,schedule,date) || 'Not available';
        if (showBalloonDate && Number(financeRows[index]['Balloon excl. VAT'])>0 && reportDay(schedule.balloonDate)!==null)
          financeRows[index]['Balloon date']=schedule.balloonDate;
        if (!includeEstimates) continue;
        const estimate=individualBalanceEstimate(answers,schedule,asset.specsJson.financeBalloonBasis,date);
        if ('amount' in estimate) {
          rows[index]['Estimated balance excl. VAT']=estimate.amount;
          rows[index]['Estimate as at']=date;
        }
      }
    }
  }
  // Legacy finance links showed individual figures. New links store an explicit choice.
  if (audience==='Financier' && scope?.includeFinanceFigures===false) {
    const privateLabels = [...paperworkFields.finance.flat().filter(f=>financeFigureField(f.key)).map(f=>f.label),
      'Purchase amount excl. VAT','Indicative loan-to-value %'];
    for (const row of rows) for (const label of privateLabels) delete row[label];
  }
  if (audience==='Financier' && scope && !sharesFinanceNote(scope)) {
    for (const row of rows) delete row['Finance note'];
  }
  const topics: ReportTopic[] = [];
  const insuranceRows = fullOwner ? rowsFor('Insurer') : rows;
  if (fullOwner) {
    for (const [i,id] of ids.entries()) {
      if (!historical) ownerAssetDetails(rows[i],records.get(id)!);
      else {
        rows[i]['Finance status']=financeRows[i].Status;
        rows[i]['Insurance status']=insuranceRows[i].Status;
        rows[i]['Asset details']='Current register details';
      }
    }
    const licenceRows = rowsFor('Licence renewal partner');
    for (const [i,row] of licenceRows.entries()) rows[i]['Licence status'] = row.Status;
    topics.push({name:'Finance',rows:financeRows}, {name:'Accounting',rows:rowsFor('Accountant')},
      {name:'Insurance',rows:insuranceRows}, {name:'Licensing',rows:licenceRows});
  }
  const index=new Map(ids.map((id,i)=>[id,i]));
  if(audience==='Dealer') {
    if(scope?.includeCardDetails && (selection ? visible('location') : scope.permissions?.location)) {
      for(const asset of assets) {
        if(asset.lastKnownLocationText)rows[index.get(asset.id)!].Location=asset.lastKnownLocationText;
      }
    }
    const permitted=new Map(scope?.sharedValues?.filter(a=>a.valueExVat!=null || a.replacementPriceExVat!=null).map(a=>[a.assetId,a]));
    const valued=assets.filter(asset=>!scope || permitted.has(asset.id));
    const runs=valued.flatMap(a=>a.valuationRunId ? [a.valuationRunId] : []);
    const payloads=new Map();
    if(runs.length){
      const result=await db.query('SELECT id,valuation_payload FROM valuation_runs WHERE user_id=$1 AND id=ANY($2::bigint[])',[owner,runs]);
      for(const run of result.rows)payloads.set(Number(run.id),run.valuation_payload);
    }
    for(const asset of valued)Object.assign(rows[index.get(asset.id)!],dealerValuationExtras(asset,payloads.get(asset.valuationRunId),!scope || permitted.get(asset.id)?.valueExVat!=null,!scope || permitted.get(asset.id)?.replacementPriceExVat!=null));
    if(!scope || scope.permissions?.maintenanceReports) {
      for(const [id,details] of await dealerServiceFacts(owner,assets)){
        if(visible('usage'))Object.assign(rows[index.get(id)!],details);
        else if(details['Service status'])rows[index.get(id)!]['Service status']=details['Service status'];
      }
    }
  }
  if(audience==='Dealer' || audience==='Owner'){
    if(!scope || scope.permissions?.maintenanceReports || scope.permissions?.addMaintenance){
      for(const asset of await attachUpcomingMaintenanceAlertsToAssets(owner,assets)){
        const row=rows[index.get(asset.id)!];row['Maintenance due']=asset.maintenanceAlerts.length;
        if (audience==='Dealer') {
          row.Overdue=asset.maintenanceAlerts.filter(alert=>alert.computedStatus==='overdue').length;
          row['Due now']=asset.maintenanceAlerts.filter(alert=>alert.computedStatus==='due').length;
          row.Upcoming=asset.maintenanceAlerts.filter(alert=>alert.computedStatus==='due_soon').length;
        }
        if(asset.maintenanceAlerts.length)row['Maintenance records']=asset.maintenanceAlerts.map(m=>[m.heading,visible('usage')?m.body:m.dueDate,m.computedStatusLabel].filter(Boolean).join(' · ')).join('; ');
      }
    }
    // Selecting Maintenance & problems grants the count. A legacy read-only
    // maintenance report did not include the underlying problem notes.
    if(!scope || scope.permissions?.loggedProblems || (audience==='Dealer' && selection && visible('maintenance'))){
      for(const asset of await attachOpenIssueNoteStatusToAssets(assets)){
        const row=rows[index.get(asset.id)!];row['Unresolved problems']=asset.issueNoteStatuses.length;
        if(asset.issueNoteStatuses.length && (!scope || scope.permissions?.loggedProblems))row['Problem records']=asset.issueNoteStatuses.map(issue=>issue.summary).join('; ');
      }
    }
  }
  if(scope && (audience==='Owner' || audience==='Dealer')) {
    const visible=new Map(scope.sharedValues?.map(asset=>[asset.assetId,asset]));
    for(const [id,i] of index) {
      const asset=visible.get(id);
      if(asset?.valueExVat==null) {
        delete rows[i]['Current value excl. VAT'];
        delete rows[i]['Current value incl. VAT'];
      }
      if(asset?.replacementPriceExVat==null)delete rows[i]['Replacement value excl. VAT'];
    }
  }
  const facilities:FacilityBalance[]=[];
  const facilitiesByAsset:Record<string,FacilityBalance[]>={};
  const additional:ReportRow[]=[];
  // An opaque server-only key lets multiple authorised links report the same
  // policy or limit once, even when its name or policy number is withheld.
  function extra(key:string,row:ReportRow) {
    extras?.set(key,row);
    additional.push(row);
  }
  if ((audience==='Insurer' || fullOwner) && includeGroupFigures) {
    // Whole-policy premiums may cover other assets. Legacy shares never include
    // them. A new premiums grant does not imply permission to identify a policy.
    if (!ownerCards && (!scope || (selection && visible('premiums')))) {
      const policies = new Map<string,ReportRow[]>();
      for (const row of insuranceRows) {
        if (row.Status!=='Insured' || row.Insurer==='Not available' || row.Policy==='Not available') continue;
        const key = insurancePolicyKey({insuranceInsurerName:String(row.Insurer || ''),insurancePolicyNumber:String(row.Policy || '')});
        if (key) {
          const members=policies.get(key) ?? [];
          members.push(row);
          policies.set(key,members);
        }
      }
      const premiums = await readPolicyPremiums(db,owner,[...policies.keys()],date);
      for (const [key,premium] of premiums) {
        const members=policies.get(key)!;
        const [row]=members;
        if (selection) {
          for (const member of scope?.includeCardDetails ? members : [row]) {
            member['Total policy premium']=premium.policyPremium;
            member['Policy premium frequency']=premium.policyPremiumPeriod;
          }
        }
        const title=visible('policy') ? row.Insurer+' · '+row.Policy : row.Asset;
        extra('premium:'+key,premiumMetric('policy',String(title),premium.policyPremium,premium.policyPremiumPeriod,fullOwner));
      }
    }
    const groups=new Map<string,{scope:string[];row:typeof rows[number];members:typeof rows}>();
    const reportedPremiums=new Set<string>();
    insuranceRows.forEach((row,i)=>{
      if (row.Status!=='Insured' || row['How is it listed?']!=='Under a group') return;
      const policy = paperwork.insurance.get(ids[i]);
      const groupName=row['Group reference']==='Not available' ? '' : String(row['Group reference'] || '');
      const groupScope=insuranceGroupScope(ids[i],{scheduleEntryId:policy?.scheduleEntryId || '',group:groupName,insuranceInsurerName:row.Insurer==='Not available'?'':String(row.Insurer),
        insurancePolicyNumber:row.Policy==='Not available'?'':String(row.Policy)});
      const entry=policy?.scheduleEntryId || groupName ? JSON.stringify(groupScope) : ids[i];
      if (policy?.groupPremium && visible('premiums') && (ownerCards || scope?.includeCardDetails || !reportedPremiums.has(entry))) {
        row['Shared group premium'] = policy.groupPremium;
        row['Group premium frequency'] = policy.groupPremiumPeriod;
        if (!ownerCards && !scope?.includeCardDetails) {
          const title=visible('policy') && groupName ? groupName : row.Asset;
          extra('group-premium:'+entry,premiumMetric('group',String(title),policy.groupPremium,policy.groupPremiumPeriod,fullOwner));
        }
        reportedPremiums.add(entry);
      }
      if (!visible('insured') || !groupName) return;
      const existing=groups.get(entry);
      if(existing) existing.members.push(row);
      else groups.set(entry,{scope:groupScope,row,members:[row]});
    });
    if (groups.size) {
      const limits=await db.query(`SELECT DISTINCT ON (h.scope) h.scope,h.amount::text FROM insurance_group_limit_history h
        JOIN jsonb_array_elements($2::jsonb) requested ON to_jsonb(h.scope)=requested.value
        WHERE owner_id=$1 AND recorded_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Johannesburg') ORDER BY h.scope,id DESC`,
        [owner,JSON.stringify(Array.from(groups.values(),g=>g.scope)),date]);
      for(const limit of limits.rows) {
        const group=groups.get(JSON.stringify(limit.scope));
        if (!group || limit.amount==null) continue;
        // Cards need the shared limit on every member. Exports and totals count it once.
        for(const member of ownerCards || scope?.includeCardDetails ? group.members : [group.row]) member['Group limit']=limit.amount;
        const name=[group.row['Group reference'],group.row.Insurer,group.row.Policy].filter(v=>v && v!=='Not available').join(' · ');
        extra('group:'+JSON.stringify(group.scope),groupLimitMetric({...(fullOwner ? {Section:'Insurance'} : {}),Metric:'Group limit · '+(visible('policy') ? name : group.row.Asset),Count:'R '+Number(limit.amount).toLocaleString('en-ZA')},Number(limit.amount)));
      }
    }
  }
  if (historical && includeGroupFigures && visible('balance')) {
    for (const row of financeRows) if ((audience==='Financier' || fullOwner) && row['Finance type']==='Shared facility') row['Facility balance']='Historical facility balance unavailable';
  }
  const facilityIds=new Map<number,string>();
  // Earlier group links only opted into a balance. Schedule disclosures need
  // explicit grants and apply to directly financed assets, never collateral.
  const reportFacilities=audience==='Financier' && !ownerCards && !scope?.includeCardDetails;
  const showTerms=reportFacilities && (!scope || (selection && visible('agreement') && scope.includeFinanceFigures!==false));
  if((audience==='Financier' || fullOwner) && includeGroupFigures && (visible('balance') || showTerms) && !historical) {
    const scheduled=new Map<string,{facility:FinanceAgreementRecord;assetId:string}>();
    for(const facility of await listFinanceAgreements(owner)){
      if (facility.agreementStatus !== 'active') continue;
      const scoped=facility.links.filter(link=>{
        const i=index.get(link.assetId);
        if (i===undefined) return false;
        const row=financeRows[i];
        return link.linkRole === 'collateral_only' ? visible('security') && !ownerCards && row['Pledged as security?']==='Yes' :
          row.Status === 'Financed' && row['Finance type']!=='Asset-specific finance';
      });
      if(!scoped.length)continue;
      const direct=scoped.filter(link=>link.linkRole!=='collateral_only');
      if (reportFacilities && direct.length) {
        const id=direct[0].assetId;
        const first=financeRows[index.get(id)!];
        for (const link of direct) {
          const i=index.get(link.assetId)!;
          facilityIds.set(i,facility.id);
          if (showTerms && facility.maturityDate) financeRows[i]['Agreement end date']=facility.maturityDate;
        }
        if (showTerms) scheduled.set(facility.id,{facility,assetId:id});
        if (visible('balance')) {
          if (facility.outstandingBalance===null) first['Facility balance']='Not available';
          if ((!scope || selection) && scope?.includeFinanceFigures!==false && facility.settlementDate)
            first['Settlement quote expiry']=facility.settlementDate;
        }
      }
      if(!visible('balance') || facility.outstandingBalance===null) continue;
      const row=financeRows[index.get(direct[0]?.assetId ?? scoped[0].assetId)!];
      // Unnamed facilities may have been labelled with a different asset's title.
      const hiddenTitle=scope && facility.links.some(link=>!index.has(link.assetId) && link.assetTitle===facility.agreementName);
      const name=visible('agreement') && !hiddenTitle ? facility.agreementName : 'Shared facility '+(facilities.length+1);
      row['Facility · '+name]=facility.outstandingBalance;
      if (facility.latestBalanceDate) row['Facility balance date · '+name]=facility.latestBalanceDate;
      if (audience==='Financier') {
        const entry={id:facility.id,name,balance:Number(facility.outstandingBalance),date:facility.latestBalanceDate};
        facilities.push(entry);
        for (const link of scoped) (facilitiesByAsset[link.assetId] ??= []).push(entry);
      }
      else additional.push({Section:'Finance',Metric:'Facility · '+facility.agreementName+' · '+(facility.latestBalanceDate ? paperworkDate(facility.latestBalanceDate) : 'Date not available'),Count:'R '+facility.outstandingBalance});
    }
    if (scheduled.size) {
      const details=await db.query(`SELECT DISTINCT ON (facility_id) facility_id,details FROM asset_finance_repayment_history
        WHERE owner_id=$1 AND facility_id=ANY($2::uuid[]) ORDER BY facility_id,id DESC`,[owner,[...scheduled.keys()]]);
      const schedules=new Map(details.rows.map(r=>[r.facility_id,r.details]));
      for (const [key,{facility,assetId}] of scheduled) {
        const row=financeRows[index.get(assetId)!];
        const {frequency,due,end}=facilityReportSchedule(facility,schedules.get(key) ?? {},date,paperwork.finance.get(assetId) ?? {});
        if (end) row['Agreement end date']=end;
        if (frequency) row['Payment frequency']=frequency;
        if (due) row['Next payment due']=due;
        if (facility.instalment!=null) row[frequency==='Monthly' ? 'Monthly instalment excl. VAT' : 'Instalment excl. VAT']=facility.instalment;
        if (facility.balloon!=null && facility.balloon>0) {
          row['Balloon excl. VAT']=facility.balloon;
          if (facility.balloonDate) row['Balloon date']=facility.balloonDate;
        }
      }
    }
  }
  const permittedRows=selection ? projectSharedRows(rows,audience,section,selection) : rows;
  for (const [id,opening] of openingDepreciation) {
    const i=index.get(id)!;
    const acquired=rows[i]['Acquisition date'];
    if (reportDay(acquired)!==null && String(acquired)>=String(rows[i]['Financial period start'])) continue;
    recordOpeningDepreciation(permittedRows[i],opening);
  }
  if(audience==='Dealer' && !scope?.includeCardDetails && ids.length){
    // Mirror register exclusions without sending group names or unselected members.
    const exclusions=await db.query<{id:string;combined:boolean;grouped:boolean}>(`SELECT a.id,
      r.include_in_combined_totals IS FALSE AS combined, EXISTS (
        SELECT 1 FROM asset_group_members m JOIN asset_groups g ON m.group_id=g.id
        WHERE g.user_id=a.user_id AND m.asset_id=a.id AND m.counts_toward_total IS FALSE
      ) AS grouped FROM asset_register_items a
      LEFT JOIN asset_registers r ON r.id=a.register_id AND r.user_id=a.user_id
      WHERE a.user_id=$1 AND a.id=ANY($2::uuid[])`,[owner,ids]);
    const flags=new Map(exclusions.rows.map(row=>[row.id,row]));
    for(const asset of assets){
      const flag=flags.get(asset.id);
      const row=permittedRows[index.get(asset.id)!];
      if(asset.registerId)markDealerRegister(row,asset.registerId,!flag?.combined);
      if(flag?.grouped || asset.specsJson?.includeInRegisterTotal===false)excludeDealerValue(row);
    }
  }
  for (const [i,id] of facilityIds) markFacility(permittedRows[i],id);
  // Only a count is needed. Keep claim text, private drafts and files out
  // of the report, including when a recipient can update recorded claims.
  if (audience==='Insurer' && (!scope || visible('claims')) && !historical && !ownerCards && !scope?.includeCardDetails && ids.length) {
    const claims=await db.query(`SELECT h.asset_id, count(*)::int AS outstanding
      FROM asset_claim_history h CROSS JOIN LATERAL jsonb_array_elements(h.claims) AS c
      WHERE h.owner_id=$1 AND h.asset_id=ANY($2::uuid[]) AND c->>'status'=ANY($3::text[])
        AND c->>'date' <= $4 GROUP BY h.asset_id`,[owner,ids,outstandingClaimStatuses,date]);
    const counts=new Map(claims.rows.map(r=>[r.asset_id,Number(r.outstanding)]));
    for (const [i,id] of ids.entries()) permittedRows[i]['Outstanding claims']=counts.get(id) ?? 0;
  }
  if(audience==='Accountant' && !ownerCards && visible('disposal')) {
    ids.forEach((id,index)=>{
      if(writeOffs.has(id) && permittedRows[index]['Disposal status']==='Disposed')permittedRows[index]['Write-off']='Yes';
    });
  }
  const summary = ownerCards ? [] : audience==='Dealer' ? dealerSummaryRows(permittedRows,date,selection)
    : audience === 'Licence renewal partner' ? licenceSummaryRows(permittedRows,date,selection)
    : audience === 'Financier' ? [] : audienceSummary(audience,permittedRows,date);
  summary.push(...additional);
  if(audience==='Accountant' || fullOwner){
    for(const [id,register] of registers) {
      const period={Section:'Accounting',Metric:'Reporting period · '+register.name, Count:paperworkDate(register.start)+' – '+paperworkDate(date)};
      extras?.set('period:'+id,period);
      summary.push(period);
    }
  }
  const documents:Array<{assetIndex:number;assetId:string;id:string;title:string}>=[];
  // Card photos and documents come from the register. Avoid loading attachments and
  // aggregating report totals on every page turn.
  if (ownerCards) return {audience,date,rows,businessName,documents,facilitiesByAsset,summary:[]};
  const selected=new Set(scope?.documentIds);
  if(scope?.actorId && visible('documents')) {
    const own=await db.query('SELECT document_id FROM asset_share_uploaded_documents WHERE token=$1 AND actor_id=$2 AND asset_id=ANY($3::uuid[])',[scope.token,scope.actorId,ids]);
    for(const item of own.rows)selected.add(item.document_id);
  }
  const showFinanceFiles=!selection && audience==='Financier' && scope?.documentIds===undefined && scope?.roleActions?.includes('viewDocuments');
  if(visible('documents') && (!scope || selected.size || showFinanceFiles)){
    const index=new Map(ids.map((id,i)=>[id,i]));
    for(const doc of await eligibleShareDocuments(owner,ids,scope?.linkedDocuments && selection ? 'Owner' : audience,historical ? date : undefined)){
      if(scope && !showFinanceFiles && !selected.has(doc.id))continue;
      const assetIndex=index.get(doc.assetId)!;
      const row=permittedRows[assetIndex];
      if(scope)documents.push({assetIndex,assetId:doc.assetId,id:doc.id,title:doc.title});
      row.Documents=row.Documents ? row.Documents+', '+doc.title : doc.title;
    }
  }
  if(audience==='Owner'){
    const photos=new Set(scope ? scope.sharedValues?.filter(a=>a.photoUrls?.length).map(a=>a.assetId) : assets.filter(a=>a.photos?.length).map(a=>a.id));
    if (visible('photos')) summary.push({Section:'Supporting',Metric:'Assets with photos',Count:ids.filter(id=>photos.has(id)).length});
    if (visible('documents')) summary.push({Section:'Supporting',Metric:scope ? 'Assets with shared documents' : 'Assets with documents',Count:permittedRows.filter(r=>r.Documents).length});
  }
  if (fullOwner) {
    const overview = ownerOverview(rows,topics,date);
    const roleByTopic = {Finance:'Financier', Accounting:'Accountant', Insurance:'Insurer', Licensing:'Licence renewal partner'} as const;
    const topicMetrics = topics.flatMap(topic =>
      audienceSummary(roleByTopic[topic.name],topic.rows,date).map(row=>({...row,Section:topic.name,
        Count:reportDay(row.Count)===null ? row.Count : paperworkDate(row.Count)})));
    return {audience,date,rows,businessName,documents,topics,summary:[...overview,...topicMetrics,...summary.filter(row=>row.Section!=='Values')]};
  }
  const sharePhotoCategory = (audience==='Dealer' && scope?.includeCardDetails) || audience === 'Financier' || audience === 'Insurer' || ((audience === 'Licence renewal partner' || audience === 'Accountant') && scope?.roleActions?.includes('addPhotos'));
  const photoCategories = sharePhotoCategory && visible('photos') && scope && !historical
    ? Object.fromEntries(assets.map(asset => [asset.id, assetPhotoCategory(asset)]))
    : undefined;
  const cardDetails = audience !== 'Licence renewal partner' && specialistSection[audience] && scope?.includeCardDetails && !historical
    ? Object.fromEntries(assets.map(asset => [asset.id, accountantIdentityFacts(asset)
        .filter(f=>visible('identity') || ['cube','market','year'].includes(f.icon))]))
    : undefined;
  const licence = audience==='Licence renewal partner';
  const ownership = scope?.includeCardDetails && !historical && specialistSection[audience] && visible(licence ? 'ownership' : 'identity')
    ? Object.fromEntries(assets.map(asset => {
        const facts=assetOwnership(asset);
        if (!visible(licence ? 'registration' : 'identity')) delete facts.engineNumber;
        return [asset.id,facts];
      }))
    : undefined;
  return {audience,date,rows:permittedRows,businessName,documents,facilitiesByAsset,photoCategories,cardDetails,ownership,
    summary:audience==='Financier' ? financeSummaryRows(permittedRows,date,facilities,scope?.includeFinanceFigures!==false,selection)
      : audience==='Insurer' || audience==='Accountant' ? recordSummaryRows(audience,summary,permittedRows,selection,date,undefined,!scope) : summary};
}
