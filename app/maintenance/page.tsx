import { DesktopWorkspaceProvider } from '../../components/DesktopWorkspace';
import { getDesktopScope, desktopWorkspace } from '../../lib/desktop-workspace';
import { redirect } from 'next/navigation';
import { requireActivePageAccess } from '../../lib/account-access';
import { getAccountProfile } from '../../lib/account-profile';
import { normalizeInternalReturnPath, readSingleSearchParam } from '../../lib/internal-return-path';
import { getDb } from '../../lib/db';
import { listIssueNotesForAssets } from '../../lib/asset-issue-notes';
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

  if (profile.accountType !== 'owner') {
    redirect('/account');
  }

  const initialAssetId = readSingleSearchParam(searchParams?.assetId).slice(0, 120);
  const requestedAction = readSingleSearchParam(searchParams?.action).toLowerCase();
  const problemId = readSingleSearchParam(searchParams?.problemId);
  let problem;
  if (requestedAction === 'schedule' && problemId) {
    const asset = await getDb().query('SELECT id FROM public.asset_register_items WHERE user_id=$1 AND id::text=$2', [session.user.id, initialAssetId]);
    if (asset.rowCount) problem = (await listIssueNotesForAssets([initialAssetId])).find(item => item.id === problemId);
    if (!problem) redirect('/asset-register');
  }
  const initialOpenAdd = Boolean(initialAssetId)
    && (readSingleSearchParam(searchParams?.add) === '1' || requestedAction === 'add' || requestedAction === 'record' || requestedAction === 'schedule');
  const initialReturnTo = normalizeInternalReturnPath(searchParams?.returnTo);

  return (
    <MaintenanceClient
      savedCost={readSingleSearchParam(searchParams?.savedCost)}
      initialProblem={problem && {id:problem.id, note:problem.note, photoUrls:problem.photoUrls}}
      initialAssetId={initialAssetId}
      initialMaintenanceId={readSingleSearchParam(searchParams?.maintenanceId).slice(0, 120)}
      initialOpenAdd={initialOpenAdd}
      initialEntryTiming={requestedAction === 'schedule' ? 'upcoming' : requestedAction === 'record' ? 'done' : undefined}
      initialOpenChecklists={Boolean(initialAssetId) && requestedAction === 'checklists'}
      initialReturnTo={initialReturnTo}
    />
  );
}
