-- Preserve existing delivery keys until a due target changes.
ALTER TABLE public.asset_maintenance_records
  ADD COLUMN IF NOT EXISTS reminder_revision timestamptz;
