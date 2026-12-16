import {allowedPaperworkField,sharedRepaymentFields} from '../../../../../../../lib/paperwork-permissions';
import {canView} from '../../../../../../../lib/asset-permissions';
import {sharesFinanceNote} from '../../../../../../../lib/financier-permissions';
import {coverTerms} from '../../../../../../../lib/insurance-cover-terms';
import {siteContextKeys} from '../../../../../../../lib/asset-site';
import {financeQuestionApplies} from '../../../../../../../lib/asset-finance-status';
import {NextRequest,NextResponse} from 'next/server';
import {PaperworkValidationError, actionFields,accountingEditFields,financeFigureField,validateAnswers,paperworkFields,bookFields,visibleQuestion} from '../../../../../../../lib/register-paperwork';
import {usesStraightLine} from '../../../../../../../lib/straight-line-estimate';
import {bookFiguresOnDate,readPaperwork,savePaperwork} from '../../../../../../../lib/register-paperwork-db';
import {registerShareAccess} from '../../../../../../../lib/register-share-access';
import {ExternalLeadAccessError} from '../../../../../../../lib/external-lead-access';
import {requireBusinessOrigin} from '../../../../../../../lib/business-network-api';

export const dynamic='force-dynamic';
type Context={params:{token:string;assetId:string}};
async function handle(request:NextRequest,{params}:Context) {
  try{
    if(request.method!=='GET')requireBusinessOrigin(request);
    const action=request.nextUrl.searchParams.get('action') || '';
    const {owner,user,section,lock,lead}=await registerShareAccess(params.token,params.assetId,action,true);
    if(!section)return new Response(null,{status:403});
    const selection=lead?.details?.permissionSelection;
    const showFigures=section!=='finance' || lead?.details?.includeFinanceFigures!==false;
    const showNote=section!=='finance' || sharesFinanceNote(lead.details ?? {});
    const fieldVisible=(key:string)=>allowedPaperworkField(selection,section,key) && (showFigures || !financeFigureField(key)) && (showNote || key!=='financeNote');
    const board = section==='accounting' && action==='accountingPaperwork';
    const fullFinance=section==='finance' && lead.details?.assetLinkAccess==='allow-updating';
    const release=section==='finance' && action==='security' && lead.details?.roleActions?.includes('release')
      ? await registerShareAccess(params.token,params.assetId,'release',true) : undefined;
    const extras=release ? ['released'] : fullFinance && action==='agreementDetails' ? ['financeType'] : [];
    const keys=(board ? accountingEditFields(lead.details?.roleActions) : actionFields(section,action)).concat(extras).filter(fieldVisible);
    const date=request.nextUrl.searchParams.get('bookDate');
    if(date!==null && request.method==='GET') {
      if(section!=='accounting' || !keys.includes('bookDate')) return new Response(null,{status:403});
      const {answers}=await readPaperwork(owner,params.assetId,section);
      const figures=await bookFiguresOnDate(owner,params.assetId,date);
      const visible=bookFields.filter(field=>keys.includes(field.key) && visibleQuestion(field,answers));
      return NextResponse.json({figures:figures && visible.length ? Object.fromEntries(visible.map(f=>[f.key,figures[f.key]])) : null},
        {headers:{'Cache-Control':'private, no-store'}});
    }
    if(!keys.length)return new Response(null,{status:403});
    async function projectedRecord(scope:NonNullable<typeof section>) {
      const value=await readPaperwork(owner,params.assetId,scope);
      const readOnlyKeys = scope === 'accounting' && action === 'classify' ? ['specialistTreatment'] : scope === 'insurance' ? ['coverProfile','siteProfile','siteAllowsNoBase',...(keys.includes('usualLocation') && value.answers.insuranceStatus === 'Insured' ? siteContextKeys : [])] : scope === 'finance' ? ['financeStatus','sharedFacility','pledged'] : [];
      if (selection && scope==='insurance') readOnlyKeys.push('insuranceStatus','listing','cover','agriculturalMotorLevel');
      if (selection && scope==='license') readOnlyKeys.push('licenseStatus');
      if (scope==='finance' && action==='statement' && value.answers.financeStatus==='Financed' && value.answers.sharedFacility!=='Yes')
        readOnlyKeys.push('agreementStart');
      if (scope==='accounting' && action==='books' && usesStraightLine(value.answers) && lead?.details?.roleActions?.includes('classify') &&
          (value.answers.disposition!=='Disposed' || lead.details.roleActions.includes('dispose'))) {
        readOnlyKeys.push('acquisitionDate','acquisitionCost','vatBasis');
        if (lead.details.roleActions.includes('dispose')) readOnlyKeys.push('disposition','disposalDate');
      }
      if(board) {
        if(keys.includes('depreciates') || keys.includes('bookDate') || keys.includes('inUse')) readOnlyKeys.push('treatment');
        if(keys.includes('bookDate')) readOnlyKeys.push('depreciates');
        if(keys.includes('carrying') && keys.includes('acquisitionCost') && keys.includes('life')) readOnlyKeys.push('disposition');
        if(keys.includes('treatment'))readOnlyKeys.push('specialistTreatment');
      }
      const fields=[...paperworkFields[scope].flat(),...bookFields];
      const current=value.answers;
      const applies=(key:string)=>visibleQuestion(fields.find(field=>field.key===key)!,current);
      // Resolve dependencies on the server if a controlling field is private.
      const allowedFields=keys.filter(key=>{
        if(!selection) return true;
        if(scope==='insurance' && !canView(selection,'policy') || scope==='license' && !canView(selection,'licence')) return applies(key);
        if(scope==='finance' && !canView(selection,'agreement')) return financeQuestionApplies(key,current.financeStatus,current.sharedFacility==='Yes');
        if(scope==='accounting' && !canView(selection,'classification')) {
          if(['depreciates','bookDate','carrying','carryingVat'].includes(key)) return applies(key);
          if(['accumulated','accumulatedVat'].includes(key)) return applies('depreciates') && applies('bookDate');
        }
        return true;
      });
      const answers=Object.fromEntries(Object.entries(current).filter(([key])=>{
        if(!allowedPaperworkField(selection,scope,key,'view')) return false;
        if(current.sharedFacility==='Yes' && key==='financeCurrentOutstandingExVat' || current.listing==='Under a group' && key==='insuredValueExVat') return false;
        if(readOnlyKeys.includes(key) || action==='books' && key==='treatment') return true;
        if(!allowedFields.includes(key)) return false;
        if(key==='financeType' || scope==='license' && key!=='licenseNote') return true;
        return applies(key) && (scope!=='finance' || fullFinance && action==='confirmStatus' && current.sharedFacility!=='Yes'
          || financeQuestionApplies(key,current.financeStatus,current.sharedFacility==='Yes',current));
      }));
      if (scope==='insurance' && answers.coverTerms) {
        const terms=coverTerms(answers.coverTerms);
        answers.coverTerms=JSON.stringify(terms.filter(term=>term.scope!=='Group'));
        answers.ownerManagedCovers=JSON.stringify(terms.filter(term=>term.scope==='Group').map(term=>term.cover));
      }
      const repayments=fullFinance && showFigures && value.answers.financeStatus==='Financed' && value.answers.sharedFacility!=='Yes' &&
        ['agreementDetails','agreementTerms'].includes(action) && lead.details?.roleActions?.includes('agreementTerms')
        ? sharedRepaymentFields(await (await import('../../../../../../../lib/finance-repayments-db')).readSharedRepayments(owner,params.assetId,{actor:user.id,lock}),selection) : undefined;
      return NextResponse.json({...value,answers,repayments,...(scope==='insurance' && canView(selection,'policy') && value.answers.scheduleEntryId ? {linkedSchedule:true} : {}),...((selection || scope==='finance' || scope==='accounting') ? {allowedFields} : {})},{headers:{'Cache-Control':'private, no-store'}});
    }
    if(request.method==='GET')return await projectedRecord(section);
    const body=await request.json();
    const answers=validateAnswers(section,body.answers);
    if(typeof body.version!=='string'||Object.keys(answers).some(key=>!keys.includes(key)))return new Response(null,{status:403});
    if(section==='finance' && action==='statement' && (!body.expected || typeof body.expected!=='object'))
      return NextResponse.json({error:'Reopen the statement balance before saving.'},{status:400});
    const expected=section==='finance' || section==='insurance' ? body.expected : undefined;
    if(expected!==undefined && (!expected || typeof expected!=='object' || Object.keys(answers).some(key=>typeof expected[key]!=='string')))
      return new Response(null,{status:400});
    const checkAccess:typeof lock=release ? async (db,ids)=>{await lock(db,ids);await release.lock(db,ids);} : lock;
    const version=await savePaperwork(owner,params.assetId,user.id,section,answers,body.version,checkAccess,action,expected,undefined,undefined,undefined,lock,fullFinance,selection);
    // Dependent answers can change on save. Return the same scoped view as a fresh read.
    if(section==='finance' || section==='accounting' || (section==='license' && action==='licence'))return await projectedRecord(section);
    return NextResponse.json({version});
  }catch(error){
    if(error instanceof ExternalLeadAccessError)return NextResponse.json({error:error.message},{status:error.status});
    if(error instanceof PaperworkValidationError || error instanceof Error && error.message.startsWith('Agreement end must'))return NextResponse.json({error:error.message},{status:400});
    if(error instanceof Error && error.message.startsWith('Another user'))return NextResponse.json({error:error.message},{status:409});
    if(error instanceof Error && error.message.startsWith('Record the security release'))return NextResponse.json({error:error.message},{status:403});
    return NextResponse.json({error:'Could not complete this paperwork request. Review the fields and retry.'},{status:400});
  }
}
export const GET=handle;
export const PUT=handle;
