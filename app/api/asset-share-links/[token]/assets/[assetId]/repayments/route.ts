import {canUpdate} from '../../../../../../../lib/asset-permissions';
import {sharedRepaymentFields} from '../../../../../../../lib/paperwork-permissions';
import type {NextRequest} from 'next/server';
import {businessBody,businessJson,requireBusinessOrigin} from '../../../../../../../lib/business-network-api';
import {registerShareAccess} from '../../../../../../../lib/register-share-access';
import {ExternalLeadAccessError} from '../../../../../../../lib/external-lead-access';
import {PaperworkValidationError} from '../../../../../../../lib/register-paperwork';
import {type DatedPayment,type PaymentEdits} from '../../../../../../../lib/finance-repayments';
import {readSharedRepayments,saveRepayment} from '../../../../../../../lib/finance-repayments-db';

export const dynamic='force-dynamic';

function sharedAction(input:unknown) {
  if (!input || typeof input!=='object' || !('kind' in input)) return;
  if (input.kind==='editSchedule' && 'edits' in input && input.edits && typeof input.edits==='object')
    return {kind:'editSchedule',edits:input.edits as PaymentEdits} as const;
  const entry=input.kind==='statement' && 'statement' in input ? input.statement : input;
  if (!entry || typeof entry!=='object' || !('amount' in entry) || typeof entry.amount!=='string' ||
      !('day' in entry) || typeof entry.day!=='string') return;
  const balance:DatedPayment={amount:entry.amount,day:entry.day};
  if (input.kind==='statement') return {kind:'statement',statement:balance} as const;
  if (input.kind==='agree' || input.kind==='clearAgreement') return {kind:input.kind,...balance} as const;
}

async function handle(request:NextRequest,{params}:{params:{token:string;assetId:string}}) {
  try {
    const writing=request.method==='PUT';
    if (writing) requireBusinessOrigin(request);
    const scope=await registerShareAccess(params.token,params.assetId,'agreementTerms',true);
    const selection=scope.lead.details?.permissionSelection;
    if (!canUpdate(selection,'agreement') || scope.audience!=='Financier' || scope.lead.details?.includeFinanceFigures===false)
      throw new ExternalLeadAccessError('Repayment figures were not shared.',403);
    const access={actor:scope.user.id,lock:scope.lock,selection};
    if (!writing) return businessJson(sharedRepaymentFields(await readSharedRepayments(scope.owner,params.assetId,access),selection));
    const body=await businessBody(request,32768);
    const action=sharedAction(body.action);
    if (typeof body.version!=='string' || !action)
      return businessJson({error:'Choose a repayment action.'},400);
    if (action.kind!=='editSchedule') {
      if (!canUpdate(selection,'balance')) throw new ExternalLeadAccessError('Balance updates were not shared.',403);
      const statement=await registerShareAccess(params.token,params.assetId,'statement',true);
      access.lock=async db=>{await scope.lock(db);await statement.lock(db);};
    }
    await saveRepayment(scope.owner,params.assetId,body.version,action,access);
    return businessJson({saved:true});
  } catch (error) {
    if (error instanceof ExternalLeadAccessError) return businessJson({error:error.message},error.status);
    if (error instanceof PaperworkValidationError) return businessJson({error:error.message},400);
    if (error instanceof Error && error.message.startsWith('Another user')) return businessJson({error:error.message},409);
    return businessJson({error:'Could not complete the repayment request.'},400);
  }
}
export const GET=handle;
export const PUT=handle;
