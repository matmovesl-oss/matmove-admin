create or replace function public.matmove_staff_permissions_valid(p_permissions jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case
    when jsonb_typeof(p_permissions) is distinct from 'array' then false
    else
      jsonb_array_length(p_permissions) between 1 and 33
      and not exists (
        select 1
        from jsonb_array_elements(p_permissions) e
        where jsonb_typeof(e) <> 'string'
          or not (e #>> '{}' = any (array[
            'dashboard','dispatch','orders','marketplace','concierge',
            'travel.overview','travel.manifest','travel.boarding','travel.payments',
            'events.overview','events.sales','events.checkin','pricing',
            'kyc','customers','account-deletions','customers.payroll_conversion',
            'financials','special','transactions','payouts',
            'games.overview','games.players','games.entries','games.winnings','games.settings','games.recovery',
            'sports','support','notifications','staff','logs','careers'
          ]::text[]))
      )
      and (
        not exists (
          select 1 from jsonb_array_elements(p_permissions) e
          where e #>> '{}' = 'customers.payroll_conversion'
        )
        or exists (
          select 1 from jsonb_array_elements(p_permissions) e
          where e #>> '{}' = 'customers'
        )
      )
      and (
        select count(distinct e) from jsonb_array_elements(p_permissions) e
      ) = jsonb_array_length(p_permissions)
  end;
$function$;

notify pgrst, 'reload schema';
