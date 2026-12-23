ALTER TABLE public.account_profiles
  ADD COLUMN IF NOT EXISTS share_archived_adverts boolean NOT NULL DEFAULT false;
