-- Run this in the Supabase SQL editor.
-- Creates content, lead vault, and integration tables with RLS policies.
-- Then run analytics-schema.sql to enable shared Overview dashboard analytics.

create extension if not exists pgcrypto;

create table if not exists public.site_content (
    id uuid primary key default gen_random_uuid(),
    singleton_key text not null unique default 'primary',
    payload jsonb not null,
    updated_at timestamptz not null default now(),
    updated_by uuid
);

create table if not exists public.articles (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique,
    title text not null,
    excerpt text not null default '',
    category text not null default 'Insurance',
    content_type text not null default 'Guide',
    content_html text not null default '',
    author_name text not null default '',
    author_credentials text not null default '',
    reviewer_name text not null default '',
    reviewer_credentials text not null default '',
    cover_image_url text not null default '',
    cover_image_alt text not null default '',
    related_service_url text not null default '',
    og_title text not null default '',
    og_description text not null default '',
    canonical_url text not null default '',
    sources jsonb not null default '[]'::jsonb,
    status text not null default 'draft' check (status in ('draft', 'review', 'published', 'archived')),
    noindex boolean not null default true,
    published_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);

create index if not exists articles_public_listing_idx on public.articles (status, published_at desc);
create index if not exists articles_category_listing_idx on public.articles (category, status, published_at desc);

create table if not exists public.articles (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique,
    title text not null,
    excerpt text not null default '',
    category text not null default 'Insurance',
    content_type text not null default 'Guide',
    content_html text not null default '',
    author_name text not null default '',
    author_credentials text not null default '',
    reviewer_name text not null default '',
    reviewer_credentials text not null default '',
    cover_image_url text not null default '',
    cover_image_alt text not null default '',
    related_service_url text not null default '',
    og_title text not null default '',
    og_description text not null default '',
    canonical_url text not null default '',
    sources jsonb not null default '[]'::jsonb,
    status text not null default 'draft' check (status in ('draft', 'review', 'published', 'archived')),
    noindex boolean not null default true,
    published_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);

alter table public.articles add column if not exists excerpt text not null default '';
alter table public.articles add column if not exists category text not null default 'Insurance';
alter table public.articles add column if not exists content_type text not null default 'Guide';
alter table public.articles add column if not exists content_html text not null default '';
alter table public.articles add column if not exists author_name text not null default '';
alter table public.articles add column if not exists author_credentials text not null default '';
alter table public.articles add column if not exists reviewer_name text not null default '';
alter table public.articles add column if not exists reviewer_credentials text not null default '';
alter table public.articles add column if not exists cover_image_url text not null default '';
alter table public.articles add column if not exists cover_image_alt text not null default '';
alter table public.articles add column if not exists related_service_url text not null default '';
alter table public.articles add column if not exists og_title text not null default '';
alter table public.articles add column if not exists og_description text not null default '';
alter table public.articles add column if not exists canonical_url text not null default '';
alter table public.articles add column if not exists sources jsonb not null default '[]'::jsonb;
alter table public.articles add column if not exists status text not null default 'draft';
alter table public.articles add column if not exists noindex boolean not null default true;
alter table public.articles add column if not exists published_at timestamptz;
alter table public.articles add column if not exists created_at timestamptz not null default now();
alter table public.articles add column if not exists updated_at timestamptz not null default now();
alter table public.articles add column if not exists updated_by uuid references auth.users(id) on delete set null;

create index if not exists articles_public_listing_idx on public.articles (status, published_at desc);
create index if not exists articles_category_listing_idx on public.articles (category, status, published_at desc);

create table if not exists public.leads (
    id bigint generated always as identity primary key,
    submission_id uuid,
    created_at timestamptz not null default now(),
    submission_date timestamptz not null default now(),
    client_name text not null,
    email text not null,
    phone text not null,
    insurance_line text not null,
    risk_details text not null,
    status text not null default 'New' check (status in ('New', 'In Progress', 'Quoted', 'Enriched')),
    intake_route text,
    source_page text,
    source text not null default 'website',
    needs_enrichment boolean not null default true,
    ai_status text not null default 'pending' check (ai_status in ('pending', 'processing', 'complete', 'failed', 'not_requested')),
    lead_context jsonb not null default '{}'::jsonb,
    producer_id text,
    metadata jsonb not null default '{}'::jsonb
);

alter table public.leads add column if not exists submission_id uuid;
alter table public.leads add column if not exists source text not null default 'website';
alter table public.leads add column if not exists needs_enrichment boolean not null default true;
alter table public.leads add column if not exists ai_status text not null default 'pending';
alter table public.leads add column if not exists lead_context jsonb not null default '{}'::jsonb;
alter table public.leads add column if not exists producer_id text;

create unique index if not exists leads_submission_id_uidx on public.leads (submission_id);

do $$
begin
    if exists (
        select 1
        from information_schema.table_constraints
        where constraint_schema = 'public'
          and table_name = 'leads'
          and constraint_name = 'leads_status_check'
    ) then
        alter table public.leads drop constraint leads_status_check;
    end if;
end $$;

alter table public.leads
    add constraint leads_status_check
    check (status in ('New', 'In Progress', 'Quoted', 'Enriched'));

do $$
begin
    if exists (
        select 1
        from information_schema.table_constraints
        where constraint_schema = 'public'
          and table_name = 'leads'
          and constraint_name = 'leads_ai_status_check'
    ) then
        alter table public.leads drop constraint leads_ai_status_check;
    end if;
end $$;

alter table public.leads
    add constraint leads_ai_status_check
    check (ai_status in ('pending', 'processing', 'complete', 'failed', 'not_requested'));

create table if not exists public.operations_log (
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    lead_id bigint references public.leads(id) on delete set null,
    event_type text not null,
    status text not null default 'success' check (status in ('success', 'warning', 'error')),
    source text not null default 'website',
    details text,
    payload jsonb not null default '{}'::jsonb
);

create table if not exists public.integration_settings (
    id uuid primary key default gen_random_uuid(),
    singleton_key text not null unique default 'primary',
    crm_api_key text,
    updated_at timestamptz not null default now(),
    updated_by uuid
);

create table if not exists public.public_runtime_settings (
    id uuid primary key default gen_random_uuid(),
    singleton_key text not null unique default 'primary',
    crm_webhook_url text,
    notification_webhook_url text,
    pipeline_webhook_url text,
    carrier_url_business text,
    carrier_url_home text,
    carrier_url_auto text,
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- Roles: dashboard access requires a profile row (default deny). Admins manage the team in the dashboard.
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null,
    full_name text not null default '',
    role text not null default 'author' check (role in ('admin', 'author')),
    active boolean not null default true,
    invited_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and active);
$$;

create or replace function public.is_author()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'author' and active);
$$;

-- The first admin must exist before access rules are tightened, or nobody could sign in to the dashboard.
do $$
begin
    if not exists (select 1 from auth.users where lower(email) = 'camani@shield-assurance.com') then
        raise exception 'Create camani@shield-assurance.com under Authentication > Users first, then run this script again.';
    end if;
end $$;

insert into public.profiles (id, email, full_name, role, active)
select id, email, split_part(email, '@', 1), 'admin', true
from auth.users
where lower(email) = 'camani@shield-assurance.com'
on conflict (id) do update set role = 'admin', active = true;

create or replace function public.guard_last_admin()
returns trigger
language plpgsql
as $$
begin
    if old.role = 'admin' and old.active
       and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active)
       and not exists (select 1 from public.profiles where role = 'admin' and active and id <> old.id) then
        raise exception 'At least one active admin is required.';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end $$;

drop trigger if exists profiles_guard_last_admin on public.profiles;
create trigger profiles_guard_last_admin
    before update or delete on public.profiles
    for each row execute function public.guard_last_admin();

alter table public.profiles enable row level security;
alter table public.site_content enable row level security;
alter table public.articles enable row level security;
alter table public.leads enable row level security;
alter table public.integration_settings enable row level security;
alter table public.public_runtime_settings enable row level security;
alter table public.operations_log enable row level security;

-- Public read of site content so public pages can render dynamic fields.
drop policy if exists "public can read site content" on public.site_content;
create policy "public can read site content"
    on public.site_content for select
    to anon, authenticated
    using (true);

-- Only admins can edit site content.
drop policy if exists "auth can write site content" on public.site_content;
drop policy if exists "admins can write site content" on public.site_content;
create policy "admins can write site content"
    on public.site_content for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

drop policy if exists "users read own profile" on public.profiles;
create policy "users read own profile"
    on public.profiles for select
    to authenticated
    using (id = auth.uid() or public.is_admin());

drop policy if exists "admins update profiles" on public.profiles;
create policy "admins update profiles"
    on public.profiles for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

drop policy if exists "public can read published articles" on public.articles;
create policy "public can read published articles"
    on public.articles for select
    to anon, authenticated
    using (status = 'published' and (published_at is null or published_at <= now()));

drop policy if exists "auth can manage articles" on public.articles;
drop policy if exists "admins manage articles" on public.articles;
create policy "admins manage articles"
    on public.articles for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- Browser users no longer write leads directly; lead creation now goes through the server-side API.
drop policy if exists "public can create leads" on public.leads;

drop policy if exists "auth can create leads" on public.leads;
drop policy if exists "admins can create leads" on public.leads;
create policy "admins can create leads"
    on public.leads for insert
    to authenticated
    with check (public.is_admin());

drop policy if exists "auth can read leads" on public.leads;
drop policy if exists "admins can read leads" on public.leads;
create policy "admins can read leads"
    on public.leads for select
    to authenticated
    using (public.is_admin());

drop policy if exists "auth can update leads" on public.leads;
drop policy if exists "admins can update leads" on public.leads;
create policy "admins can update leads"
    on public.leads for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- Private integration secrets (API key) for admins only.
drop policy if exists "auth can read integration settings" on public.integration_settings;
drop policy if exists "admins can read integration settings" on public.integration_settings;
create policy "admins can read integration settings"
    on public.integration_settings for select
    to authenticated
    using (public.is_admin());

drop policy if exists "auth can write integration settings" on public.integration_settings;
drop policy if exists "admins can write integration settings" on public.integration_settings;
create policy "admins can write integration settings"
    on public.integration_settings for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- Public runtime settings can be read by public form handler and edited by admins.
drop policy if exists "public can read runtime settings" on public.public_runtime_settings;
create policy "public can read runtime settings"
    on public.public_runtime_settings for select
    to anon, authenticated
    using (true);

drop policy if exists "auth can write runtime settings" on public.public_runtime_settings;
drop policy if exists "admins can write runtime settings" on public.public_runtime_settings;
create policy "admins can write runtime settings"
    on public.public_runtime_settings for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

drop policy if exists "auth can read operations log" on public.operations_log;
drop policy if exists "admins can read operations log" on public.operations_log;
create policy "admins can read operations log"
    on public.operations_log for select
    to authenticated
    using (public.is_admin());

drop policy if exists "auth can write operations log" on public.operations_log;
drop policy if exists "admins can write operations log" on public.operations_log;
create policy "admins can write operations log"
    on public.operations_log for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- Seed singleton rows if missing.
insert into public.site_content (singleton_key, payload)
select 'primary', '{"company":{"officePhone":"(800) 555-0199","officePhoneLink":"+18005550199","supportEmail":"support@shield-assurance.com","linkedinUrl":"#","twitterUrl":"#"},"agents":[{"id":"leadership","name":"Team Members","title":"Shield Assurance LLC","bio":"Shield Assurance LLC was founded with a straightforward mission: eliminate corporate red tape and provide Arizona families and business owners with transparent, responsive risk guidance.","image":""}]}'::jsonb
where not exists (select 1 from public.site_content where singleton_key = 'primary');

insert into public.integration_settings (singleton_key)
select 'primary'
where not exists (select 1 from public.integration_settings where singleton_key = 'primary');

insert into public.public_runtime_settings (
    singleton_key,
    crm_webhook_url,
    notification_webhook_url,
    pipeline_webhook_url,
    carrier_url_business,
    carrier_url_home,
    carrier_url_auto
)
select 'primary', null, null, null, null, null, null
where not exists (select 1 from public.public_runtime_settings where singleton_key = 'primary');

-- Article workflow: authors work on drafts; only admins publish into the live public.articles table.
create table if not exists public.article_drafts (
    id uuid primary key default gen_random_uuid(),
    article_id uuid references public.articles(id) on delete set null,
    author_id uuid not null references public.profiles(id),
    assigned_to uuid references public.profiles(id),
    slug text not null default '',
    title text not null default '',
    excerpt text not null default '',
    category text not null default 'Insurance',
    content_type text not null default 'Guide',
    content_html text not null default '',
    author_name text not null default '',
    author_credentials text not null default '',
    reviewer_name text not null default '',
    reviewer_credentials text not null default '',
    cover_image_url text not null default '',
    cover_image_alt text not null default '',
    related_service_url text not null default '',
    og_title text not null default '',
    og_description text not null default '',
    canonical_url text not null default '',
    sources jsonb not null default '[]'::jsonb,
    published_at timestamptz,
    workflow_status text not null default 'draft' check (workflow_status in ('draft', 'in_review', 'changes_requested', 'published')),
    review_notes text not null default '',
    submitted_at timestamptz,
    reviewed_by uuid references public.profiles(id),
    reviewed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.article_drafts drop constraint if exists article_drafts_workflow_status_check;
alter table public.article_drafts
    add constraint article_drafts_workflow_status_check
    check (workflow_status in ('draft', 'in_review', 'changes_requested', 'published'));

create index if not exists article_drafts_workflow_idx on public.article_drafts (workflow_status, updated_at desc);
create index if not exists article_drafts_author_idx on public.article_drafts (author_id);
create index if not exists article_drafts_assigned_idx on public.article_drafts (assigned_to);
create unique index if not exists article_drafts_one_per_article on public.article_drafts (article_id) where article_id is not null;

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    type text not null,
    title text not null,
    body text not null default '',
    link text not null default '',
    read_at timestamptz,
    emailed_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

-- Direct API writes by non-admins cannot touch ownership or review fields; the workflow functions below do that.
create or replace function public.guard_article_draft()
returns trigger
language plpgsql
as $$
begin
    new.updated_at := now();
    if current_user in ('anon', 'authenticated') and not public.is_admin() then
        if tg_op = 'INSERT' then
            new.author_id := auth.uid();
            new.article_id := null;
            new.assigned_to := null;
            new.workflow_status := 'draft';
            new.review_notes := '';
            new.submitted_at := null;
            new.reviewed_by := null;
            new.reviewed_at := null;
        else
            new.author_id := old.author_id;
            new.article_id := old.article_id;
            new.assigned_to := old.assigned_to;
            new.workflow_status := old.workflow_status;
            new.review_notes := old.review_notes;
            new.submitted_at := old.submitted_at;
            new.reviewed_by := old.reviewed_by;
            new.reviewed_at := old.reviewed_at;
            new.created_at := old.created_at;
        end if;
    end if;
    return new;
end $$;

drop trigger if exists article_drafts_guard on public.article_drafts;
create trigger article_drafts_guard
    before insert or update on public.article_drafts
    for each row execute function public.guard_article_draft();

alter table public.article_drafts enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "drafts readable by owner or admin" on public.article_drafts;
create policy "drafts readable by owner or admin"
    on public.article_drafts for select
    to authenticated
    using (public.is_admin() or author_id = auth.uid() or assigned_to = auth.uid());

drop policy if exists "drafts insertable by team" on public.article_drafts;
create policy "drafts insertable by team"
    on public.article_drafts for insert
    to authenticated
    with check (public.is_admin() or (public.is_author() and author_id = auth.uid()));

drop policy if exists "drafts editable while open" on public.article_drafts;
create policy "drafts editable while open"
    on public.article_drafts for update
    to authenticated
    using (
        public.is_admin()
        or (public.is_author() and (author_id = auth.uid() or assigned_to = auth.uid()) and workflow_status in ('draft', 'changes_requested'))
    )
    with check (
        public.is_admin()
        or (public.is_author() and (author_id = auth.uid() or assigned_to = auth.uid()))
    );

drop policy if exists "drafts deletable by owner or admin" on public.article_drafts;
create policy "drafts deletable by owner or admin"
    on public.article_drafts for delete
    to authenticated
    using (
        public.is_admin()
        or (public.is_author() and author_id = auth.uid() and workflow_status = 'draft' and article_id is null)
    );

drop policy if exists "users read own notifications" on public.notifications;
create policy "users read own notifications"
    on public.notifications for select
    to authenticated
    using (user_id = auth.uid());

-- Internal helper: never callable directly from the browser.
create or replace function public.notify_user(p_user uuid, p_type text, p_title text, p_body text, p_link text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id uuid;
begin
    if p_user is null or p_user = auth.uid() then
        return null;
    end if;
    insert into public.notifications (user_id, created_by, type, title, body, link)
    values (p_user, auth.uid(), p_type, p_title, coalesce(p_body, ''), coalesce(p_link, ''))
    returning id into v_id;
    return v_id;
end $$;

create or replace function public.submit_draft(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    d public.article_drafts;
    admin_row record;
    ids uuid[] := '{}';
    nid uuid;
    me text;
begin
    select * into d from public.article_drafts where id = p_id for update;
    if not found then
        raise exception 'Draft not found.';
    end if;
    if not (public.is_admin() or (public.is_author() and (d.author_id = auth.uid() or d.assigned_to = auth.uid()))) then
        raise exception 'You cannot submit this draft.';
    end if;
    if d.workflow_status not in ('draft', 'changes_requested') then
        raise exception 'This draft is already in review.';
    end if;
    if btrim(d.title) = '' or btrim(d.content_html) = '' then
        raise exception 'Add a title and content before submitting.';
    end if;

    update public.article_drafts set workflow_status = 'in_review', submitted_at = now() where id = p_id;

    select coalesce(nullif(full_name, ''), email) into me from public.profiles where id = auth.uid();
    for admin_row in select id from public.profiles where role = 'admin' and active loop
        nid := public.notify_user(admin_row.id, 'submitted', 'Article ready for review', format('%s submitted "%s".', me, d.title), '#/articles/review');
        if nid is not null then
            ids := ids || nid;
        end if;
    end loop;
    return jsonb_build_object('notification_ids', to_jsonb(ids));
end $$;

create or replace function public.withdraw_draft(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    d public.article_drafts;
begin
    select * into d from public.article_drafts where id = p_id for update;
    if not found then
        raise exception 'Draft not found.';
    end if;
    if not (public.is_admin() or (public.is_author() and (d.author_id = auth.uid() or d.assigned_to = auth.uid()))) then
        raise exception 'You cannot change this draft.';
    end if;
    if d.workflow_status <> 'in_review' then
        raise exception 'Only drafts in review can be withdrawn.';
    end if;
    update public.article_drafts set workflow_status = 'draft', submitted_at = null where id = p_id;
end $$;

create or replace function public.request_changes(p_id uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    d public.article_drafts;
    ids uuid[] := '{}';
    nid uuid;
begin
    if not public.is_admin() then
        raise exception 'Only admins can request changes.';
    end if;
    if btrim(coalesce(p_note, '')) = '' then
        raise exception 'Tell the author what to change.';
    end if;
    select * into d from public.article_drafts where id = p_id for update;
    if not found then
        raise exception 'Draft not found.';
    end if;
    if d.workflow_status <> 'in_review' then
        raise exception 'Only drafts in review can be sent back.';
    end if;

    update public.article_drafts
    set workflow_status = 'changes_requested', review_notes = btrim(p_note), reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_id;

    nid := public.notify_user(coalesce(d.assigned_to, d.author_id), 'changes_requested', 'Changes requested', format('"%s": %s', d.title, btrim(p_note)), '#/articles/' || p_id || '/edit');
    if nid is not null then
        ids := ids || nid;
    end if;
    return jsonb_build_object('notification_ids', to_jsonb(ids));
end $$;

create unique index if not exists articles_one_published_service_destination
on public.articles (related_service_url)
where status = 'published' and related_service_url <> '';

create or replace function public.publish_draft(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    d public.article_drafts;
    live_id uuid;
    ids uuid[] := '{}';
    nid uuid;
begin
    if not public.is_admin() then
        raise exception 'Only admins can publish.';
    end if;
    select * into d from public.article_drafts where id = p_id for update;
    if not found then
        raise exception 'Draft not found.';
    end if;
    if btrim(d.title) = '' or btrim(d.content_html) = '' or btrim(d.slug) = '' then
        raise exception 'Title and content are required.';
    end if;

    live_id := d.article_id;
    if live_id is not null and exists (select 1 from public.articles where id = live_id) then
        update public.articles set
            title = d.title, excerpt = d.excerpt, category = d.category, content_type = d.content_type,
            content_html = d.content_html, author_name = d.author_name, author_credentials = d.author_credentials,
            reviewer_name = d.reviewer_name, reviewer_credentials = d.reviewer_credentials,
            cover_image_url = d.cover_image_url, cover_image_alt = d.cover_image_alt,
            related_service_url = d.related_service_url, og_title = d.og_title, og_description = d.og_description,
            canonical_url = d.canonical_url, sources = d.sources, status = 'published', noindex = false,
            published_at = coalesce(d.published_at, published_at, now()), updated_at = now(), updated_by = auth.uid()
        where id = live_id;
    else
        insert into public.articles (
            slug, title, excerpt, category, content_type, content_html, author_name, author_credentials,
            reviewer_name, reviewer_credentials, cover_image_url, cover_image_alt, related_service_url,
            og_title, og_description, canonical_url, sources, status, noindex, published_at, updated_by
        ) values (
            d.slug, d.title, d.excerpt, d.category, d.content_type, d.content_html, d.author_name, d.author_credentials,
            d.reviewer_name, d.reviewer_credentials, d.cover_image_url, d.cover_image_alt, d.related_service_url,
            d.og_title, d.og_description, d.canonical_url, d.sources, 'published', false, coalesce(d.published_at, now()), auth.uid()
        ) returning id into live_id;
    end if;

    update public.article_drafts
    set article_id = live_id, workflow_status = 'published', review_notes = '', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where id = p_id;

    nid := public.notify_user(d.author_id, 'published', 'Article published', format('"%s" is now live.', d.title), '');
    if nid is not null then
        ids := ids || nid;
    end if;
    return jsonb_build_object('article_id', live_id, 'notification_ids', to_jsonb(ids));
end $$;

-- Opens (or creates) the working copy of a live article, optionally assigning it to a team member.
create or replace function public.create_draft_from_article(p_article_id uuid, p_assignee uuid default null, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    a public.articles;
    draft_id uuid;
    ids uuid[] := '{}';
    nid uuid;
begin
    if not public.is_admin() then
        raise exception 'Only admins can revise live articles.';
    end if;
    select * into a from public.articles where id = p_article_id;
    if not found then
        raise exception 'Article not found.';
    end if;
    if p_assignee is not null and not exists (select 1 from public.profiles where id = p_assignee and active and role = 'author') then
        raise exception 'Choose an active writer.';
    end if;

    select id into draft_id from public.article_drafts where article_id = p_article_id;
    if draft_id is null then
        insert into public.article_drafts (
            article_id, author_id, assigned_to, slug, title, excerpt, category, content_type, content_html,
            author_name, author_credentials, reviewer_name, reviewer_credentials, cover_image_url, cover_image_alt,
            related_service_url, og_title, og_description, canonical_url, sources, published_at,
            workflow_status, review_notes
        ) values (
            p_article_id, coalesce(p_assignee, auth.uid()), p_assignee, a.slug, a.title, a.excerpt, a.category, a.content_type, a.content_html,
            a.author_name, a.author_credentials, a.reviewer_name, a.reviewer_credentials, a.cover_image_url, a.cover_image_alt,
            a.related_service_url, a.og_title, a.og_description, a.canonical_url, a.sources, a.published_at,
            case when p_assignee is not null then 'changes_requested' else 'draft' end, coalesce(btrim(p_note), '')
        ) returning id into draft_id;
    elsif p_assignee is not null then
        update public.article_drafts
        set assigned_to = p_assignee, workflow_status = 'changes_requested', review_notes = coalesce(btrim(p_note), ''), reviewed_by = auth.uid(), reviewed_at = now()
        where id = draft_id;
    else
        update public.article_drafts
        set workflow_status = 'draft', review_notes = '', reviewed_by = null, reviewed_at = null
        where id = draft_id and workflow_status = 'published';
    end if;

    if p_assignee is not null then
        nid := public.notify_user(p_assignee, 'assigned', 'Article assigned to you', format('"%s" needs your edits.%s', a.title, case when btrim(coalesce(p_note, '')) <> '' then ' ' || btrim(p_note) else '' end), '#/articles/' || draft_id || '/edit');
        if nid is not null then
            ids := ids || nid;
        end if;
    end if;
    return jsonb_build_object('draft_id', draft_id, 'notification_ids', to_jsonb(ids));
end $$;

create or replace function public.assign_draft(p_id uuid, p_assignee uuid, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    d public.article_drafts;
    ids uuid[] := '{}';
    nid uuid;
begin
    if not public.is_admin() then
        raise exception 'Only admins can assign articles.';
    end if;
    if not exists (select 1 from public.profiles where id = p_assignee and active and role = 'author') then
        raise exception 'Choose an active writer.';
    end if;
    select * into d from public.article_drafts where id = p_id for update;
    if not found then
        raise exception 'Draft not found.';
    end if;

    update public.article_drafts
    set assigned_to = p_assignee, workflow_status = 'changes_requested', review_notes = coalesce(btrim(p_note), ''), reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_id;

    nid := public.notify_user(p_assignee, 'assigned', 'Article assigned to you', format('"%s" needs your edits.%s', d.title, case when btrim(coalesce(p_note, '')) <> '' then ' ' || btrim(p_note) else '' end), '#/articles/' || p_id || '/edit');
    if nid is not null then
        ids := ids || nid;
    end if;
    return jsonb_build_object('notification_ids', to_jsonb(ids));
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void
language sql
security definer
set search_path = public
as $$
    update public.notifications
    set read_at = now()
    where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
$$;

revoke all on function public.notify_user(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.submit_draft(uuid) from public, anon;
revoke all on function public.withdraw_draft(uuid) from public, anon;
revoke all on function public.request_changes(uuid, text) from public, anon;
revoke all on function public.publish_draft(uuid) from public, anon;
revoke all on function public.create_draft_from_article(uuid, uuid, text) from public, anon;
revoke all on function public.assign_draft(uuid, uuid, text) from public, anon;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.submit_draft(uuid) to authenticated;
grant execute on function public.withdraw_draft(uuid) to authenticated;
grant execute on function public.request_changes(uuid, text) to authenticated;
grant execute on function public.publish_draft(uuid) to authenticated;
grant execute on function public.create_draft_from_article(uuid, uuid, text) to authenticated;
grant execute on function public.assign_draft(uuid, uuid, text) to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- Copy unpublished articles into drafts without deleting the original rows.
insert into public.article_drafts (
    author_id, slug, title, excerpt, category, content_type, content_html, author_name, author_credentials,
    reviewer_name, reviewer_credentials, cover_image_url, cover_image_alt, related_service_url,
    og_title, og_description, canonical_url, sources, workflow_status, created_at, updated_at
)
select
    (select id from public.profiles where role = 'admin' and active order by created_at limit 1),
    slug, title, excerpt, category, content_type, content_html, author_name, author_credentials,
    reviewer_name, reviewer_credentials, cover_image_url, cover_image_alt, related_service_url,
    og_title, og_description, canonical_url, sources, 'draft', created_at, updated_at
from public.articles
where status in ('draft', 'review')
    and not exists (
            select 1 from public.article_drafts d
            where d.article_id = public.articles.id
                or (d.article_id is null and d.slug = public.articles.slug)
    );

-- Resources hub: admin-managed tools, guides, and partner links (articles come from public.articles).
create table if not exists public.resources (
    id uuid primary key default gen_random_uuid(),
    type text not null default 'tool' check (type in ('tool', 'guide', 'partner')),
    title text not null check (char_length(btrim(title)) > 0),
    description text not null default '',
    url text not null check (url ~* '^(https?://|/)'),
    icon text not null default 'link' check (icon ~ '^[a-z0-9-]+$'),
    sort_order integer not null default 0,
    published boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);

create index if not exists resources_listing_idx on public.resources (published, type, sort_order);

alter table public.resources enable row level security;

drop policy if exists "public can read published resources" on public.resources;
create policy "public can read published resources"
    on public.resources for select
    to anon, authenticated
    using (published);

drop policy if exists "admins manage resources" on public.resources;
create policy "admins manage resources"
    on public.resources for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

create table if not exists public.legal_documents (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique check (slug in ('terms-of-use', 'privacy-policy')),
    title text not null default '',
    effective_date date,
    last_revised date,
    content_html text not null default '',
    pdf_url text,
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);

alter table public.legal_documents enable row level security;

drop policy if exists "public can read legal documents" on public.legal_documents;
create policy "public can read legal documents"
    on public.legal_documents for select
    to anon, authenticated
    using (true);

drop policy if exists "admins manage legal documents" on public.legal_documents;
create policy "admins manage legal documents"
    on public.legal_documents for all
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

create table if not exists public.ad_lead_drafts (
    token_hash text primary key,
    landing_kind text not null check (landing_kind in ('personal', 'business')),
    draft_payload jsonb not null default '{}'::jsonb,
    resume_email_sent_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    expires_at timestamptz not null
);

alter table public.ad_lead_drafts add column if not exists resume_email_sent_at timestamptz;
create index if not exists ad_lead_drafts_expiry_idx on public.ad_lead_drafts (expires_at);

alter table public.ad_lead_drafts enable row level security;
revoke all on table public.ad_lead_drafts from anon, authenticated;
