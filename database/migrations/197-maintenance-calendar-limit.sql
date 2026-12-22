ALTER TABLE public.asset_maintenance_records ADD COLUMN IF NOT EXISTS calendar_limit jsonb;
ALTER TABLE public.asset_register_items ADD COLUMN IF NOT EXISTS meter_confirmed_at timestamptz;

-- Runs before reconcile_tracking_usage_reading consumes the same-reading flag.
CREATE OR REPLACE FUNCTION public.maintenance_meter_confirmation() RETURNS trigger LANGUAGE plpgsql AS $meter$
BEGIN
  IF current_setting('aim4price.tracking_usage_write',true)='on' THEN
    IF nullif(current_setting('aim4price.actual_meter_at',true),'') IS NOT NULL THEN
      NEW.meter_confirmed_at := current_setting('aim4price.actual_meter_at')::timestamptz;
      PERFORM set_config('aim4price.actual_meter_at','',true);
    END IF;
  ELSIF NEW.hours IS NULL THEN
    NEW.meter_confirmed_at := NULL;
  ELSIF TG_OP='INSERT' OR NEW.hours IS DISTINCT FROM OLD.hours OR current_setting('aim4price.confirm_usage',true)='on' THEN
    NEW.meter_confirmed_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $meter$;
CREATE OR REPLACE TRIGGER maintenance_meter_confirmation BEFORE INSERT OR UPDATE ON public.asset_register_items
  FOR EACH ROW EXECUTE FUNCTION public.maintenance_meter_confirmation();
