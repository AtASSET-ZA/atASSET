import { getDb } from './db';
import type { HeaderNotificationItem } from './notifications';
import { transferDate } from './transfer-instructions';

type SellerTransfer = {
  id: string;
  asset_title: string;
  transfer_reason: string;
  register_id: string | null;
  receipt_id: string;
  status: 'claimed' | 'pending';
  expires_at: Date;
  claimed_at: Date;
};

export async function listTransferNotifications(userId: string): Promise<HeaderNotificationItem[]> {
  const result = await getDb().query<SellerTransfer>(`
    SELECT o.id, o.asset_title, o.transfer_reason, o.status, o.expires_at, o.claimed_at,
           e.register_id, e.id AS receipt_id
    FROM public.asset_transfer_offers o
    JOIN public.asset_lifecycle_events e ON e.id = o.sale_event_id
      AND e.owner_user_id = o.seller_user_id AND e.transfer_offer_id = o.id
    WHERE o.seller_user_id = $1 AND (
      (o.status = 'pending' AND o.expires_at > now() AND o.expires_at <= now() + interval '72 hours')
      OR (o.status = 'claimed' AND e.transfer_status = 'claimed' AND o.claimed_at > now() - interval '30 days')
    )`, [userId]).catch(error => {
    // A new installation may not have created its first transfer yet.
    if (error.code === '42P01' || error.code === '42703') return { rows: [] };
    throw error;
  });
  return result.rows.map(row => {
    const recipient = row.transfer_reason === 'traded_in' ? 'dealer' : 'buyer';
    if (row.status === 'claimed') {
      const params = new URLSearchParams({ receiptId: row.receipt_id });
      if (row.register_id) params.set('registerId', row.register_id);
      else params.set('scope', 'combined');
      return {
        id: 'transfer-claimed:' + row.id, category: 'asset_transfer', tone: 'success',
        title: 'Transfer completed',
        body: `The ${recipient} has claimed your ${row.asset_title}. Your receipt is saved in Disposed Assets.`,
        href: '/disposed-assets?' + params, createdAtIso: new Date(row.claimed_at).toISOString(),
      };
    }
    const expiry = new Date(row.expires_at);
    return {
      id: 'transfer-expiry:' + row.id + ':' + expiry.toISOString(), category: 'asset_transfer', tone: 'warning',
      title: 'Transfer code expires soon',
      body: `The ${recipient} hasn’t claimed your ${row.asset_title}. The code expires on ${transferDate(expiry.toISOString())}.`,
      href: '/account/asset-transfers?transferId=' + encodeURIComponent(row.id),
      createdAtIso: new Date(expiry.getTime() - 72 * 3600000).toISOString(),
    };
  });
}
