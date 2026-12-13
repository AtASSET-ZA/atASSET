-- Preserve existing participation once. Assets added later require an explicit listing.
do $$
begin
  if to_regclass('public.discovery_listings') is null then
    create table public.discovery_listings (
      asset_id uuid primary key references public.asset_register_items(id) on delete cascade,
      owner_id text not null,
      visible boolean not null default false,
      public_preview boolean not null default false,
      interests text[] not null default '{}'
        check (interests <@ array['Hire','Contracting','Purchase offers','General enquiries'])
    );
    insert into public.discovery_listings (asset_id, owner_id, visible, public_preview)
    select asset.id, asset.user_id, true, true
    from public.asset_register_items asset
    join public.account_profiles owner on owner.user_id = asset.user_id
    where owner.discovery_participation_enabled and owner.account_status = 'active'
      and coalesce(to_jsonb(asset)->>'lifecycle_state','active') = 'active'
      and (owner.account_type = 'owner' or (owner.account_type in ('dealer','business')
        and exists (select 1 from public.asset_registers r where r.id = asset.register_id
          and r.user_id = asset.user_id and r.is_primary)));
  end if;
end $$;
