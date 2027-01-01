import { revalidatePath } from 'next/cache';
import { requireAdminPageAccess } from '../../../lib/account-access';
import { listSignupHelpRequests, markSignupContacted } from '../../../lib/owner-signup-support';
import styles from './page.module.css';

async function markContacted(data: FormData) {
  'use server';
  const session = await requireAdminPageAccess();
  const id = data.get('userId');
  const audience = data.get('audience');
  if (audience !== 'owner' && audience !== 'business') return;
  if (typeof id !== 'string' || !id) return;
  await markSignupContacted(audience, id, session.user.id);
  revalidatePath('/admin/billing');
}

export default async function SignupHelpRequests({ audience }: { audience: 'owner' | 'business' }) {
  const title = audience === 'owner' ? 'Owner' : 'Business';
  const requests = await listSignupHelpRequests(audience);
  if (!requests.length) return null;

  return (
    <details className={styles.panel}>
      <summary className={styles.requestsHeading}>{title} help requests ({requests.length})</summary>
      <p>Contact each account holder to confirm the work and price before starting. Marking a request as contacted only clears it from this list.</p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead><tr><th>Requested</th><th>{title}</th><th>Package</th><th>Help requested</th><th>Follow-up</th></tr></thead>
          <tbody>
            {requests.map(request => (
              <tr key={request.id}>
                <td>{request.created_at.toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg' })}</td>
                <td>{request.name}<br />{request.email}</td>
                <td>{request.description}</td>
                <td>{request.services.map(service => <div key={service.label}>{service.label} · {service.price}</div>)}</td>
                <td>
                  <form action={markContacted}>
                    <input type="hidden" name="audience" value={audience} />
                    <input type="hidden" name="userId" value={request.id} />
                    <button className={styles.button} type="submit" aria-label={`Mark ${request.email} as contacted`}>Mark contacted</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
