-- Manual adverts have no register item. Existing references stay intact.
ALTER TABLE IF EXISTS public.marketplace_listings
  ALTER COLUMN asset_register_item_id DROP NOT NULL;
