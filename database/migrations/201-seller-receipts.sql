-- Older claims moved seller events to the buyer. Restore only records with
-- an independently verified original owner, register and completed offer.
DO $$
BEGIN
  IF to_regclass('public.asset_transfer_offers') IS NOT NULL THEN
    UPDATE public.asset_lifecycle_events e
    SET owner_user_id = r.user_id, register_id = r.id
    FROM public.asset_registers r
    WHERE e.original_owner_user_id = r.user_id
      AND e.asset_snapshot_json->>'registerId' = r.id::text
      AND e.owner_user_id <> r.user_id
      AND e.event_type IN ('disposed','acquired','existing_added','disposal_reversed')
      AND EXISTS (
        SELECT 1 FROM public.asset_transfer_offers o
        WHERE o.seller_user_id = r.user_id AND o.status = 'claimed'
          AND o.asset_register_item_id = e.asset_register_item_id
          AND (o.sale_event_id = e.id OR (e.event_type <> 'disposed' AND e.created_at <= o.claimed_at))
      );
  END IF;
END $$;
