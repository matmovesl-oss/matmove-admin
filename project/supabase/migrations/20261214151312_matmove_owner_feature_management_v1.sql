-- Main Owner-only, default-off feature control for Spin & Win.
-- The flag is server-managed; browser roles cannot read or mutate these tables.
begin;

create table if not exists public.matmove_admin_feature_flags (
  feature_key text primary key check (feature_key in ('spin_win')),
  enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.matmove_admin_feature_flag_audit (
  id bigint generated always as identity primary key,
  feature_key text not null check (feature_key in ('spin_win')),
  previous_enabled boolean not null,
  next_enabled boolean not null,
  actor_id uuid not null,
  changed_at timestamptz not null default clock_timestamp()
);

alter table public.matmove_admin_feature_flags enable row level security;
alter table public.matmove_admin_feature_flag_audit enable row level security;

revoke all on table public.matmove_admin_feature_flags from public, anon, authenticated;
revoke all on table public.matmove_admin_feature_flag_audit from public, anon, authenticated;
grant select, insert, update on table public.matmove_admin_feature_flags to service_role;
grant select, insert on table public.matmove_admin_feature_flag_audit to service_role;
revoke all on sequence public.matmove_admin_feature_flag_audit_id_seq from public, anon, authenticated;
grant usage, select on sequence public.matmove_admin_feature_flag_audit_id_seq to service_role;

insert into public.matmove_admin_feature_flags (feature_key, enabled)
values ('spin_win', false)
on conflict (feature_key) do nothing;

create or replace function public.matmove_admin_feature_audit_immutable()
returns trigger
language plpgsql
set search_path = 'pg_catalog'
as $function$
begin
  raise exception 'FORBIDDEN: Feature activation audit records are append-only.';
end;
$function$;

drop trigger if exists matmove_admin_feature_flag_audit_immutable
  on public.matmove_admin_feature_flag_audit;
create trigger matmove_admin_feature_flag_audit_immutable
before update or delete on public.matmove_admin_feature_flag_audit
for each row execute function public.matmove_admin_feature_audit_immutable();

create or replace function public.matmove_admin_set_feature_flag(
  p_actor_id uuid,
  p_feature_key text,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = 'pg_catalog', 'public'
as $function$
declare
  v_previous boolean;
begin
  if p_actor_id is null
     or p_feature_key is distinct from 'spin_win'
     or p_enabled is null then
    raise exception 'INVALID: A valid feature and state are required.';
  end if;

  -- Recheck the canonical staff record inside the database. The API also
  -- verifies the live Admin bearer token and session before calling this RPC.
  if not exists (
    select 1
    from public.matmove_staff_access a
    where a.id = p_actor_id
      and a.is_active = true
      and a.removed_at is null
      and a.is_owner = true
  ) then
    raise exception 'FORBIDDEN: Only the active Main Owner can change feature activation.';
  end if;

  insert into public.matmove_admin_feature_flags (feature_key, enabled)
  values (p_feature_key, false)
  on conflict (feature_key) do nothing;

  select f.enabled
    into v_previous
    from public.matmove_admin_feature_flags f
   where f.feature_key = p_feature_key
   for update;

  update public.matmove_admin_feature_flags
     set enabled = p_enabled,
         updated_by = p_actor_id,
         updated_at = clock_timestamp()
   where feature_key = p_feature_key;

  if v_previous is distinct from p_enabled then
    insert into public.matmove_admin_feature_flag_audit
      (feature_key, previous_enabled, next_enabled, actor_id)
    values
      (p_feature_key, v_previous, p_enabled, p_actor_id);
  end if;

  return jsonb_build_object(
    'featureKey', p_feature_key,
    'enabled', p_enabled,
    'changed', v_previous is distinct from p_enabled
  );
end;
$function$;

revoke all on function public.matmove_admin_set_feature_flag(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.matmove_admin_set_feature_flag(uuid, text, boolean)
  to service_role;

notify pgrst, 'reload schema';
commit;
