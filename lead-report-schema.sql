-- Run in Supabase SQL Editor AFTER analytics-schema.sql and account-access-schema.sql.
-- Aggregate lead counts from the CRM leads table for the Overview dashboard.
-- Returns counts only (no names, contact details, or lead IDs), gated by analytics.view.
create or replace function public.get_lead_report(p_days integer default 28)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    end_day date := (now() at time zone 'UTC')::date + 1;
    start_day date;
    prior_day date;
    tracking_since timestamptz;
    result jsonb;
begin
    if not public.has_permission('analytics.view') then
        raise exception 'Analytics access required' using errcode = '42501';
    end if;
    if p_days is null or p_days not in (7, 28, 90) then
        raise exception 'Reporting period must be 7, 28, or 90 days';
    end if;
    start_day := end_day - p_days;
    prior_day := start_day - p_days;
    select min(occurred_at) into tracking_since from public.analytics_events;
    with received as (
        select (created_at at time zone 'UTC')::date as day,
            coalesce(nullif(btrim(source), ''), 'website') as source
        from public.leads
        where created_at >= prior_day::timestamp at time zone 'UTC'
          and created_at < end_day::timestamp at time zone 'UTC'
    ), days as (
        select d::date as day from generate_series(start_day::timestamp, (end_day - 1)::timestamp, interval '1 day') d
    )
    select jsonb_build_object(
        'days', p_days, 'start', start_day, 'end', end_day - 1, 'timezone', 'UTC',
        'current', (select count(*) from received where day >= start_day),
        'previous', (select count(*) from received where day < start_day),
        'allTime', (select count(*) from public.leads),
        'trackingSince', tracking_since,
        'sinceTracking', case when tracking_since is null then 0
            else (select count(*) from public.leads where created_at >= tracking_since) end,
        'series', (select jsonb_agg(jsonb_build_object('day', d.day,
            'leads', (select count(*) from received r where r.day = d.day)) order by d.day) from days d),
        'sources', coalesce((select jsonb_agg(jsonb_build_object('label', source, 'leads', total) order by total desc, source)
            from (select source, count(*) as total from received where day >= start_day group by source) grouped), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;
revoke all on function public.get_lead_report(integer) from public, anon;
grant execute on function public.get_lead_report(integer) to authenticated;
