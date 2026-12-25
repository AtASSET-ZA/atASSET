import { notFound } from 'next/navigation';
import { requireActivePageAccess } from './account-access';
import { getServerSession, isAdminSupportSession } from './auth-session';
import { getAccountProfile } from './account-profile';

export async function currentAccountingOwner() {
  const { session } = await requireActivePageAccess();
  const desktop = await getServerSession();
  if (!desktop || desktop.user.id !== session.user.id || isAdminSupportSession(desktop)) return null;
  if ((await getAccountProfile(session.user)).accountType !== 'owner') return null;
  return session.user.id;
}


export async function accountingOwner() {
  const owner = await currentAccountingOwner();
  if (!owner) notFound();
  return owner;
}
