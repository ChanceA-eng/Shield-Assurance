-- Run in Supabase SQL Editor AFTER supabase-schema.sql, then deploy the updated site.
-- Events are consented, pseudonymous browser measurements, not advertising impressions.
-- No names, contact fields, IP addresses, query strings, or full referrer URLs are stored.
create table if not exists public.analytics_events (
    id uuid primary key,
    occurred_at timestamptz not null default now(),
    visitor_id uuid not null,
    session_id uuid not null,
    event_type text not null check (event_type in ('page_view', 'engagement', 'form_start', 'form_submit', 'quote_click', 'coverage_select', 'form_error', 'faq_open')),
    path text not null check (length(path) between 1 and 240 and path ~ '^/' and path !~ '[?#@]'),
    source text not null default 'direct' check (length(source) between 1 and 80),
    medium text not null default 'none' check (length(medium) between 1 and 40),
    campaign text not null default '' check (length(campaign) <= 100),
    device text not null check (device in ('Desktop', 'Mobile', 'Tablet')),
    region text not null default 'Unknown' check (region in ('Unknown', 'Tucson', 'Phoenix', 'Other Arizona', 'Outside Arizona')),
    detail text not null default '' check (length(detail) <= 100),
    seconds integer not null default 0 check (seconds between 0 and 60)
);

do $$
begin
    if exists (
        select 1 from information_schema.table_constraints
        where constraint_schema = 'public'
          and table_name = 'analytics_events'
          and constraint_name = 'analytics_events_event_type_check'
    ) then
        alter table public.analytics_events drop constraint analytics_events_event_type_check;
    end if;
end $$;
alter table public.analytics_events
    add constraint analytics_events_event_type_check
    check (event_type in ('page_view', 'engagement', 'form_start', 'form_submit', 'quote_click', 'coverage_select', 'form_error', 'faq_open'));

create index if not exists analytics_events_period_idx on public.analytics_events (occurred_at);
alter table public.analytics_events enable row level security;
revoke all on public.analytics_events from anon, authenticated;

-- Only the fixed ingestion function can write. Visitors cannot read events.
create or replace function public.record_analytics_event(p_event jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_event->>'consent' is distinct from 'true'
       or octet_length(p_event::text) > 2048
       or coalesce(p_event->>'path', '') ~ '^/admin(/|$)' then
        raise exception 'Invalid analytics event';
    end if;
    insert into public.analytics_events (
        id, visitor_id, session_id, event_type, path, source, medium, campaign, device, region, detail, seconds
    ) values (
        (p_event->>'id')::uuid, (p_event->>'visitor_id')::uuid, (p_event->>'session_id')::uuid,
        p_event->>'event_type', p_event->>'path', p_event->>'source', p_event->>'medium',
        coalesce(p_event->>'campaign', ''), p_event->>'device', coalesce(p_event->>'region', 'Unknown'),
        coalesce(p_event->>'detail', ''), coalesce((p_event->>'seconds')::integer, 0)
    ) on conflict (id) do nothing;
end;
$$;
revoke all on function public.record_analytics_event(jsonb) from public;
grant execute on function public.record_analytics_event(jsonb) to anon, authenticated;

create or replace function public.get_analytics_report(p_days integer default 28)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    start_day date;
    prior_day date;
    end_day date := (now() at time zone 'UTC')::date + 1;
    result jsonb;
begin
    if not public.is_admin() then
        raise exception 'Admin access required' using errcode = '42501';
    end if;
    if p_days not in (7, 28, 90) or p_days is null then
        raise exception 'Reporting period must be 7, 28, or 90 days';
    end if;
    start_day := end_day - p_days;
    prior_day := start_day - p_days;
    with events as materialized (
        select *, (occurred_at at time zone 'UTC')::date as day
        from public.analytics_events
        where occurred_at >= prior_day::timestamp at time zone 'UTC'
          and occurred_at < end_day::timestamp at time zone 'UTC'
    ), periods as (
        select 'current' as period, start_day as lo, end_day as hi
        union all select 'previous', prior_day, start_day
    ), session_stats as (
        select p.period, e.session_id,
            bool_or(e.event_type = 'page_view') as visited,
            bool_or(e.event_type = 'form_start') as started,
            bool_or(e.event_type = 'form_submit') as submitted,
            sum(e.seconds) as seconds
        from periods p join events e on e.day >= p.lo and e.day < p.hi
        group by p.period, e.session_id
    ), summaries as (
        select p.period, jsonb_build_object(
            'visitors', count(distinct e.visitor_id) filter (where e.event_type = 'page_view'),
            'views', count(*) filter (where e.event_type = 'page_view'),
            'sessions', (select count(*) from session_stats s where s.period = p.period and s.visited),
            'starts', (select count(*) from session_stats s where s.period = p.period and s.started),
            'leads', count(*) filter (where e.event_type = 'form_submit'),
            'selections', count(*) filter (where e.event_type = 'coverage_select'),
            'faq_opens', count(*) filter (where e.event_type = 'faq_open'),
            'converting', (select count(*) from session_stats s where s.period = p.period and s.started and s.submitted),
            'engaged', (select count(*) from session_stats s where s.period = p.period and s.seconds >= 15),
            'seconds', coalesce(sum(e.seconds), 0),
            'errors', count(*) filter (where e.event_type = 'form_error')
        ) as summary
        from periods p left join events e on e.day >= p.lo and e.day < p.hi
        group by p.period
    ), days as (
        select d::date as day from generate_series(start_day::timestamp, (end_day - 1)::timestamp, interval '1 day') d
    ), series as (
        select d.day, count(distinct e.visitor_id) filter (where e.event_type = 'page_view') as visitors,
            count(*) filter (where e.event_type = 'page_view') as views,
            count(distinct e.session_id) filter (where e.event_type = 'form_start') as starts,
            count(*) filter (where e.event_type = 'form_submit') as leads
        from days d left join events e on e.day = d.day group by d.day
    ), dimensions as (
        select v.kind, v.label,
            count(*) filter (where e.event_type = 'page_view') as views,
            count(distinct e.visitor_id) filter (where e.event_type = 'page_view') as visitors,
            count(*) filter (where e.event_type = 'form_submit') as leads,
            coalesce(sum(e.seconds), 0) as seconds,
            count(*) filter (where e.event_type = 'coverage_select') as selections,
            count(*) filter (where e.event_type = 'faq_open') as faq_opens
        from events e cross join lateral (values
            ('sources', e.source || ' / ' || e.medium),
            ('campaigns', nullif(e.campaign, '')),
            ('pages', e.path),
            ('devices', e.device),
            ('regions', e.region),
            ('coverage', case when e.event_type = 'coverage_select' then nullif(e.detail, '') end),
            ('faq_questions', case when e.event_type = 'faq_open' then nullif(e.detail, '') end)
        ) as v(kind, label)
        where e.day >= start_day and v.label is not null
        group by v.kind, v.label
    ), ranked as (
        select *, row_number() over (partition by kind order by views desc, selections desc, leads desc, label) as rank
        from dimensions
    )
    select jsonb_build_object(
        'days', p_days, 'start', start_day, 'end', end_day - 1, 'timezone', 'UTC', 'generatedAt', now(),
        'current', (select summary from summaries where period = 'current'),
        'previous', (select summary from summaries where period = 'previous'),
        'series', (select jsonb_agg(to_jsonb(s) order by s.day) from series s),
        'breakdowns', coalesce((
            select jsonb_object_agg(kind, rows) from (
                select kind, jsonb_agg(jsonb_build_object(
                    'label', label, 'views', views, 'visitors', visitors, 'leads', leads,
                    'seconds', seconds, 'selections', selections, 'faq_opens', faq_opens
                ) order by rank) as rows
                from ranked where rank <= 10 group by kind
            ) grouped
        ), '{}'::jsonb)
    ) into result;
    return result;
end;
$$;
revoke all on function public.get_analytics_report(integer) from public;
grant execute on function public.get_analytics_report(integer) to authenticated;

-- Retention: schedule this as a daily database job (e.g. Supabase Cron).
-- delete from public.analytics_events where occurred_at < now() - interval '180 days';
