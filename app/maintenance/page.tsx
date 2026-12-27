import { DesktopWorkspaceProvider } from '../../components/DesktopWorkspace';
import { getDesktopScope, desktopWorkspace } from '../../lib/desktop-workspace';
import { redirect } from 'next/navigation';
import { requireActivePageAccess } from '../../lib/account-access';
import { getAccountProfile } from '../../lib/account-profile';
import { normalizeInternalReturnPath, readSingleSearchParam } from '../../lib/internal-return-path';
import { getDb } from '../../lib/db';
import { listIssueNotesForAssets } from '../../lib/asset-issue-notes';
import { ensureAssetMaintenanceTables } from '../../lib/asset-maintenance';
import { openRepairId } from '../../lib/maintenance-links';
import { getAssetRegisterItemById } from '../../lib/asset-register-db';
import { listAssetRegisters } from '../../lib/asset-registers';
import MaintenanceClient from './maintenance-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type MaintenancePageProps = {
  searchParams?: {
    desktopMembershipId?: string;
    assetId?: string | string[];
    problemId?: string;
    savedCost?: string;
    maintenanceId?: string | string[];
    add?: string | string[];
    action?: string | string[];
    returnTo?: string | string[];
  };
};

export default async function MaintenancePage({ searchParams }: MaintenancePageProps) {
  const desktop = await getDesktopScope(searchParams?.desktopMembershipId);
  if (desktop) {
    if (!desktop.grant.permissions.viewMaintenance) redirect('/team/access');
    return <DesktopWorkspaceProvider workspace={desktopWorkspace(desktop)}><MaintenanceClient initialAssetId={readSingleSearchParam(searchParams?.assetId)} /></DesktopWorkspaceProvider>;
  }
  const { session } = await requireActivePageAccess();

  const profile = await getAccountProfile({
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
  });

  const initialAssetId = readSingleSearchParam(searchParams?.assetId).slice(0, 120);
  const requestedAction = readSingleSearchParam(searchParams?.action).toLowerCase();
  const problemId = readSingleSearchParam(searchParams?.problemId);
  // Business registers are held by the business. External shares must always
  // use the independently permission-checked tracking flow.
  let businessRegister: {id:string; source:'own'|'registers'} | undefined;
  if (profile.accountType !== 'owner') {
    if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') redirect('/account');
    if (!initialAssetId) redirect('/tracking');
    const owned = await getAssetRegisterItemById(session.user.id,initialAssetId);
    const register = owned && (await listAssetRegisters(session.user.id)).find(r=>r.id===owned.registerId);
    if (!register) redirect('/tracking');
    businessRegister = {id:register.id,source:register.isPrimary?'own':'registers'};
    if (!problemId && ['record','schedule','add'].includes(requestedAction)) {
      redirect('/tracking?'+new URLSearchParams({entry:requestedAction,assetId:initialAssetId,
        source:businessRegister.source,clientId:register.id}));
    }
    if (!problemId && requestedAction!=='checklists' && !searchParams?.maintenanceId) redirect('/tracking');
  }
  let problem;
  if (requestedAction === 'schedule' && problemId) {
    const asset = await getDb().query('SELECT id FROM public.asset_register_items WHERE user_id=$1 AND id::text=$2', [session.user.id, initialAssetId]);
    if (asset.rowCount) problem = (await listIssueNotesForAssets([initialAssetId])).find(item => item.id === problemId);
    if (!problem || problem.notedAtIso) redirect(businessRegister ? '/tracking' : '/asset-register');
    await ensureAssetMaintenanceTables();
    const existing = await openRepairId(getDb(),session.user.id,initialAssetId,problemId);
    if (existing) redirect('/maintenance?'+new URLSearchParams({assetId:initialAssetId,maintenanceId:existing}));
  }
  const initialOpenAdd = Boolean(initialAssetId)
    && (readSingleSearchParam(searchParams?.add) === '1' || requestedAction === 'add' || requestedAction === 'record' || requestedAction === 'schedule');
  const initialReturnTo = normalizeInternalReturnPath(searchParams?.returnTo);

  return (
    <MaintenanceClient
      businessRegister={businessRegister}
      savedCost={readSingleSearchParam(searchParams?.savedCost)}
      initialProblem={problem && {id:problem.id, note:problem.note, photoUrls:problem.photoUrls}}
      initialAssetId={initialAssetId}
      initialMaintenanceId={readSingleSearchParam(searchParams?.maintenanceId).slice(0, 120)}
      initialOpenAdd={initialOpenAdd}
      initialEntryTiming={requestedAction === 'schedule' ? 'upcoming' : requestedAction === 'record' ? 'done' : undefined}
      initialOpenChecklists={Boolean(initialAssetId) && requestedAction === 'checklists'}
      initialReturnTo={businessRegister ? '/tracking' : initialReturnTo}
    />
  );
}
