create table if not exists private.matmove_marketplace_moderation (
  entity_type text not null check (entity_type in ('storefront','product')),
  entity_id uuid not null,
  is_blocked boolean not null default false,
  reason text,
  updated_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (entity_type, entity_id),
  check (is_blocked is false or nullif(btrim(reason),'') is not null)
);

alter table private.matmove_marketplace_moderation enable row level security;
revoke all on table private.matmove_marketplace_moderation from public, anon, authenticated;
grant usage on schema private to anon, authenticated;

create or replace function private.matmove_marketplace_is_blocked(p_entity_type text, p_entity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select moderation.is_blocked
    from private.matmove_marketplace_moderation moderation
    where moderation.entity_type = p_entity_type
      and moderation.entity_id = p_entity_id
  ), false);
$function$;

revoke all on function private.matmove_marketplace_is_blocked(text, uuid) from public, anon, authenticated;
grant execute on function private.matmove_marketplace_is_blocked(text, uuid) to anon, authenticated;

drop policy if exists matmove_storefront_public_read on public.merchant_storefronts;
create policy matmove_storefront_public_read
on public.merchant_storefronts
for select
to anon, authenticated
using (
  is_published is true
  and not private.matmove_marketplace_is_blocked('storefront', merchant_id)
);

drop policy if exists matmove_catalog_published_read on public.products;
create policy matmove_catalog_published_read
on public.products
for select
to anon, authenticated
using (
  is_available is true
  and deleted_at is null
  and not private.matmove_marketplace_is_blocked('product', id)
  and not private.matmove_marketplace_is_blocked('storefront', merchant_id)
);

create or replace function public.matmove_marketplace_admin_snapshot(p_limit integer default 1000)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  cap integer := least(greatest(coalesce(p_limit, 1000), 1), 1000);
  store_total bigint;
  product_total bigint;
  order_total bigint;
  completed_order_total bigint;
  store_rows jsonb;
  product_rows jsonb;
begin
  if actor is null or not public.matmove_admin_session_valid() then
    raise exception 'SESSION_INVALID: A current Admin session is required.';
  end if;
  if not public.matmove_admin_can('marketplace') then
    raise exception 'FORBIDDEN: Marketplace access has not been assigned.';
  end if;

  select count(*) into store_total from public.merchant_storefronts;
  select count(*) into product_total from public.products;

  -- Only aggregate marketplace order counts are exposed; customer/order fields remain private.
  select
    count(*),
    count(*) filter (where lower(coalesce(status,'')) = 'completed')
  into order_total, completed_order_total
  from public.app_orders;

  select coalesce(jsonb_agg(to_jsonb(storefront_rows) order by storefront_rows.created_at desc), '[]'::jsonb)
  into store_rows
  from (
    select
      storefront.merchant_id,
      storefront.slug,
      storefront.display_name,
      storefront.description,
      storefront.location_label,
      storefront.is_published,
      storefront.latitude,
      storefront.longitude,
      storefront.delivery_enabled,
      storefront.delivery_radius_km,
      storefront.created_at,
      storefront.updated_at,
      coalesce(moderation.is_blocked, false) as admin_suspended,
      moderation.reason as admin_suspended_reason,
      moderation.updated_at as admin_suspended_at
    from public.merchant_storefronts storefront
    left join private.matmove_marketplace_moderation moderation
      on moderation.entity_type = 'storefront'
      and moderation.entity_id = storefront.merchant_id
    order by storefront.created_at desc
    limit cap
  ) storefront_rows;

  select coalesce(jsonb_agg(to_jsonb(product_rows) order by product_rows.created_at desc nulls last), '[]'::jsonb)
  into product_rows
  from (
    select
      product.id,
      product.merchant_id,
      product.name,
      product.price,
      product.currency,
      product.description,
      product.is_available,
      product.deleted_at,
      product.category,
      product.subcategory,
      product.subcategory_other,
      product.created_at,
      coalesce(moderation.is_blocked, false) as admin_paused,
      moderation.reason as admin_paused_reason,
      moderation.updated_at as admin_paused_at
    from public.products product
    left join private.matmove_marketplace_moderation moderation
      on moderation.entity_type = 'product'
      and moderation.entity_id = product.id
    order by product.created_at desc nulls last, product.id desc
    limit cap
  ) product_rows;

  return jsonb_build_object(
    'storefronts', store_rows,
    'products', product_rows,
    'storefront_total', store_total,
    'product_total', product_total,
    'order_total', order_total,
    'completed_order_total', completed_order_total
  );
end;
$function$;

create or replace function public.matmove_marketplace_admin_set_storefront_suspension(
  p_merchant_id uuid,
  p_suspended boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  target public.merchant_storefronts%rowtype;
  old_blocked boolean := false;
  old_reason text;
begin
  if actor is null or not public.matmove_admin_session_valid() then
    raise exception 'SESSION_INVALID: A current Admin session is required.';
  end if;
  if not public.matmove_admin_can('marketplace') then
    raise exception 'FORBIDDEN: Marketplace access has not been assigned.';
  end if;
  if p_merchant_id is null or p_suspended is null
    or nullif(btrim(p_reason),'') is null
    or length(btrim(p_reason)) < 5 or length(p_reason) > 500 then
    raise exception 'INVALID: Provide a merchant and a moderation reason of 5 to 500 characters.';
  end if;

  select * into target
  from public.merchant_storefronts
  where merchant_id = p_merchant_id
  for update;
  if not found then raise exception 'NOT_FOUND: Storefront not found.'; end if;

  select moderation.is_blocked, moderation.reason
  into old_blocked, old_reason
  from private.matmove_marketplace_moderation moderation
  where moderation.entity_type = 'storefront'
    and moderation.entity_id = p_merchant_id
  for update;
  old_blocked := coalesce(old_blocked, false);

  if old_blocked = p_suspended then
    return jsonb_build_object('success', true, 'changed', false, 'admin_suspended', old_blocked, 'message', 'No moderation change was required.');
  end if;

  insert into private.matmove_marketplace_moderation(
    entity_type, entity_id, is_blocked, reason, updated_by, created_at, updated_at
  ) values (
    'storefront', p_merchant_id, p_suspended,
    case when p_suspended then btrim(p_reason) else null end,
    actor, clock_timestamp(), clock_timestamp()
  )
  on conflict (entity_type, entity_id) do update
  set is_blocked = excluded.is_blocked,
      reason = excluded.reason,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at;

  insert into public.admin_audit_logs(
    admin_id, action, resource_type, resource_id, target_profile_id,
    before_data, after_data, metadata, reason
  ) values (
    actor,
    case when p_suspended then 'marketplace_storefront_suspended' else 'marketplace_storefront_restored' end,
    'merchant_storefronts',
    p_merchant_id,
    p_merchant_id,
    jsonb_build_object('admin_suspended', old_blocked, 'reason', old_reason, 'is_published', target.is_published),
    jsonb_build_object('admin_suspended', p_suspended, 'reason', case when p_suspended then btrim(p_reason) else null end, 'is_published', target.is_published),
    jsonb_build_object('source', 'admin_marketplace', 'merchant_id', p_merchant_id),
    btrim(p_reason)
  );

  return jsonb_build_object(
    'success', true,
    'changed', true,
    'admin_suspended', p_suspended,
    'message', case when p_suspended
      then 'Storefront suspended. Its public store and product listings are hidden.'
      else 'Storefront suspension removed. Merchant publication settings are unchanged.'
    end
  );
end;
$function$;

create or replace function public.matmove_marketplace_admin_set_product_pause(
  p_product_id uuid,
  p_paused boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  target public.products%rowtype;
  old_blocked boolean := false;
  old_reason text;
begin
  if actor is null or not public.matmove_admin_session_valid() then
    raise exception 'SESSION_INVALID: A current Admin session is required.';
  end if;
  if not public.matmove_admin_can('marketplace') then
    raise exception 'FORBIDDEN: Marketplace access has not been assigned.';
  end if;
  if p_product_id is null or p_paused is null
    or nullif(btrim(p_reason),'') is null
    or length(btrim(p_reason)) < 5 or length(btrim(p_reason)) > 500 then
    raise exception 'INVALID: Provide a product and a moderation reason of 5 to 500 characters.';
  end if;

  select * into target
  from public.products
  where id = p_product_id and deleted_at is null
  for update;
  if not found then raise exception 'NOT_FOUND: Active product not found.'; end if;

  select moderation.is_blocked, moderation.reason
  into old_blocked, old_reason
  from private.matmove_marketplace_moderation moderation
  where moderation.entity_type = 'product'
    and moderation.entity_id = p_product_id
  for update;
  old_blocked := coalesce(old_blocked, false);

  if old_blocked = p_paused then
    return jsonb_build_object('success', true, 'changed', false, 'admin_paused', old_blocked, 'message', 'No moderation change was required.');
  end if;

  insert into private.matmove_marketplace_moderation(
    entity_type, entity_id, is_blocked, reason, updated_by, created_at, updated_at
  ) values (
    'product', p_product_id, p_paused,
    case when p_paused then btrim(p_reason) else null end,
    actor, clock_timestamp(), clock_timestamp()
  )
  on conflict (entity_type, entity_id) do update
  set is_blocked = excluded.is_blocked,
      reason = excluded.reason,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at;

  insert into public.admin_audit_logs(
    admin_id, action, resource_type, resource_id, target_profile_id,
    before_data, after_data, metadata, reason
  ) values (
    actor,
    case when p_paused then 'marketplace_product_paused' else 'marketplace_product_restored' end,
    'products',
    p_product_id,
    target.merchant_id,
    jsonb_build_object('admin_paused', old_blocked, 'reason', old_reason, 'is_available', target.is_available, 'category', target.category, 'subcategory', target.subcategory),
    jsonb_build_object('admin_paused', p_paused, 'reason', case when p_paused then btrim(p_reason) else null end, 'is_available', target.is_available, 'category', target.category, 'subcategory', target.subcategory),
    jsonb_build_object('source', 'admin_marketplace', 'merchant_id', target.merchant_id),
    btrim(p_reason)
  );

  return jsonb_build_object(
    'success', true,
    'changed', true,
    'admin_paused', p_paused,
    'message', case when p_paused
      then 'Product listing paused. Merchant availability has not been changed.'
      else 'Admin pause removed. Merchant availability has not been changed.'
    end
  );
end;
$function$;

revoke all on function public.matmove_marketplace_admin_snapshot(integer) from public, anon, authenticated;
revoke all on function public.matmove_marketplace_admin_set_storefront_suspension(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.matmove_marketplace_admin_set_product_pause(uuid, boolean, text) from public, anon, authenticated;

grant execute on function public.matmove_marketplace_admin_snapshot(integer) to authenticated;
grant execute on function public.matmove_marketplace_admin_set_storefront_suspension(uuid, boolean, text) to authenticated;
grant execute on function public.matmove_marketplace_admin_set_product_pause(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
