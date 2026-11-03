-- Run after supabase-schema.sql and analytics-schema.sql. Transactional and repeatable.
begin;

alter table public.profiles add column if not exists is_owner boolean not null default false;
alter table public.profiles add column if not exists role_title text not null default '';
alter table public.profiles add column if not exists permissions text[] not null default '{}';
alter table public.profiles add column if not exists password_set_at timestamptz;
alter table public.profiles add column if not exists first_dashboard_at timestamptz;
alter table public.profiles add column if not exists last_dashboard_at timestamptz;

do $$
begin
    if not exists (select 1 from public.profiles where is_owner) then
        if (select count(*) from public.profiles where role = 'admin' and active) <> 1 then
            raise exception 'Exactly one existing active admin is required to bind the owner account. No changes were applied.';
        end if;
        update public.profiles set is_owner = true, role_title = 'Owner' where role = 'admin' and active;
        update public.profiles set role_title = 'Writer', permissions = array['articles.view','articles.edit','articles.submit']
        where not is_owner and role = 'author';
    end if;
end $$;
create unique index if not exists profiles_single_owner on public.profiles (is_owner) where is_owner;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and is_owner and active); $$;

create or replace function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = public
as $$
    select exists (select 1 from public.profiles where id = auth.uid() and active
        and (is_owner or p_permission = any(permissions)));
$$;
create or replace function public.is_author()
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_permission('articles.edit'); $$;

create table if not exists public.account_audit (
    id uuid primary key default gen_random_uuid(),
    actor_id uuid,
    subject_id uuid,
    action text not null,
    details jsonb not null default '{}',
    created_at timestamptz not null default now()
);
alter table public.account_audit enable row level security;
drop policy if exists "owner reads account audit" on public.account_audit;
create policy "owner reads account audit" on public.account_audit for select to authenticated using (public.is_admin());

create or replace function public.guard_account_access()
returns trigger language plpgsql security definer set search_path = public
as $$
declare allowed text[] := array[
    'analytics.view','leads.view','leads.edit','leads.export','articles.view','articles.edit','articles.submit',
    'articles.review','articles.publish','articles.delete','resources.view','resources.manage',
    'website.view','website.publish','agency.view','agency.manage','legal.view','legal.publish',
    'integrations.view','integrations.manage'];
begin
    if tg_op = 'DELETE' then
        if old.is_owner then raise exception 'The owner account cannot be removed.'; end if;
        return old;
    end if;
    if tg_op = 'UPDATE' then
        if new.is_owner is distinct from old.is_owner then raise exception 'Owner identity cannot be changed.'; end if;
        if old.is_owner and (not new.active or new.role <> 'admin') then raise exception 'Owner access cannot be restricted.'; end if;
    elsif new.is_owner then
        raise exception 'Additional owners cannot be created.';
    end if;
    if not new.is_owner and new.role <> 'author' then raise exception 'Only the owner has administrator authority. Use a custom role title.'; end if;
    if not (new.permissions <@ allowed) then raise exception 'Unknown account permission.'; end if;
    if char_length(new.role_title) > 80 then raise exception 'Role title must be 80 characters or fewer.'; end if;
    if tg_op = 'UPDATE' and (new.permissions is distinct from old.permissions or new.role_title is distinct from old.role_title or new.active is distinct from old.active) then
        insert into public.account_audit(actor_id, subject_id, action, details)
        values(auth.uid(), new.id, 'access_changed', jsonb_build_object('role_title',new.role_title,'permissions',new.permissions,'active',new.active));
    end if;
    return new;
end $$;
drop trigger if exists profiles_guard_last_admin on public.profiles;
drop trigger if exists profiles_access_guard on public.profiles;
create trigger profiles_access_guard before insert or update or delete on public.profiles
for each row execute function public.guard_account_access();

-- Clients never write lifecycle facts or permission grants directly.
revoke update on public.profiles from authenticated;
grant update (full_name, role_title, permissions, active) on public.profiles to authenticated;

create or replace function public.track_auth_lifecycle()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
    if new.encrypted_password is distinct from old.encrypted_password and coalesce(new.encrypted_password,'') <> '' then
        update public.profiles set password_set_at = now() where id = new.id;
        insert into public.account_audit(subject_id, action) values(new.id, 'password_set');
    end if;
    return new;
end $$;
drop trigger if exists shield_auth_lifecycle on auth.users;
create trigger shield_auth_lifecycle after update on auth.users for each row execute function public.track_auth_lifecycle();

create or replace function public.record_dashboard_visit()
returns void language plpgsql security definer set search_path = public
as $$
begin
    if not exists(select 1 from public.profiles where id = auth.uid() and active) then raise exception 'Dashboard access is unavailable.'; end if;
    update public.profiles set first_dashboard_at = coalesce(first_dashboard_at, now()), last_dashboard_at = now() where id = auth.uid();
end $$;
revoke all on function public.record_dashboard_visit() from public, anon;
grant execute on function public.record_dashboard_visit() to authenticated;

create or replace function public.get_team_accounts()
returns jsonb language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Only the owner can inspect account status.'; end if;
    return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
        'account_created_at',u.created_at,'invited_at',u.invited_at,'email_confirmed_at',u.email_confirmed_at,
        'last_sign_in_at',u.last_sign_in_at,'password_configured',coalesce(u.encrypted_password,'') <> ''
    ) order by p.created_at,p.id) from public.profiles p left join auth.users u on u.id=p.id), '[]'::jsonb);
end $$;
revoke all on function public.get_team_accounts() from public, anon;
grant execute on function public.get_team_accounts() to authenticated;

-- Rate limits contain only hashes, never passwords or email-link tokens.
create table if not exists public.account_email_limits (
    key text primary key, window_at timestamptz not null default now(), requests integer not null default 0
);
alter table public.account_email_limits enable row level security;
create or replace function public.reserve_account_email(p_key text, p_limit integer, p_seconds integer)
returns boolean language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
    insert into public.account_email_limits(key,requests) values(p_key,1)
    on conflict(key) do update set
        requests = case when account_email_limits.window_at < now() - make_interval(secs=>p_seconds) then 1 else account_email_limits.requests+1 end,
        window_at = case when account_email_limits.window_at < now() - make_interval(secs=>p_seconds) then now() else account_email_limits.window_at end
    returning requests into n;
    delete from public.account_email_limits where window_at < now() - interval '2 days';
    return n <= p_limit;
end $$;
revoke all on function public.reserve_account_email(text,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_account_email(text,integer,integer) to service_role;

-- Replace every legacy permission-bearing table policy, preserving public read policies.
drop policy if exists "drafts readable by owner or admin" on public.article_drafts;
create policy "drafts readable by owner or admin" on public.article_drafts for select to authenticated
using(public.has_permission('articles.view'));
drop policy if exists "drafts insertable by team" on public.article_drafts;
create policy "drafts insertable by team" on public.article_drafts for insert to authenticated
with check(public.has_permission('articles.edit') and author_id=auth.uid());
drop policy if exists "drafts editable while open" on public.article_drafts;
create policy "drafts editable while open" on public.article_drafts for update to authenticated
using(public.has_permission('articles.edit') and (public.has_permission('articles.review') or public.has_permission('articles.publish') or workflow_status in ('draft','changes_requested')))
with check(public.has_permission('articles.edit'));
drop policy if exists "drafts deletable by owner or admin" on public.article_drafts;
create policy "drafts deletable by owner or admin" on public.article_drafts for delete to authenticated
using(public.has_permission('articles.delete'));

drop policy if exists "admins manage articles" on public.articles;
drop policy if exists "team reads articles" on public.articles;
drop policy if exists "team publishes articles" on public.articles;
drop policy if exists "team updates articles" on public.articles;
drop policy if exists "team deletes articles" on public.articles;
create policy "team reads articles" on public.articles for select to authenticated using(public.has_permission('articles.view'));
create policy "team publishes articles" on public.articles for insert to authenticated with check(public.has_permission('articles.publish'));
create policy "team updates articles" on public.articles for update to authenticated using(public.has_permission('articles.publish')) with check(public.has_permission('articles.publish'));
create policy "team deletes articles" on public.articles for delete to authenticated using(public.has_permission('articles.delete'));
drop policy if exists "admins can read leads" on public.leads;
create policy "admins can read leads" on public.leads for select to authenticated using(public.has_permission('leads.view'));
drop policy if exists "admins can update leads" on public.leads;
create policy "admins can update leads" on public.leads for update to authenticated using(public.has_permission('leads.edit')) with check(public.has_permission('leads.edit'));
drop policy if exists "admins manage resources" on public.resources;
drop policy if exists "team reads resources" on public.resources;
drop policy if exists "team inserts resources" on public.resources;
drop policy if exists "team updates resources" on public.resources;
drop policy if exists "team deletes resources" on public.resources;
create policy "team reads resources" on public.resources for select to authenticated using(public.has_permission('resources.view'));
create policy "team inserts resources" on public.resources for insert to authenticated with check(public.has_permission('resources.manage'));
create policy "team updates resources" on public.resources for update to authenticated using(public.has_permission('resources.manage')) with check(public.has_permission('resources.manage'));
create policy "team deletes resources" on public.resources for delete to authenticated using(public.has_permission('resources.manage'));
drop policy if exists "admins manage legal documents" on public.legal_documents;
create policy "admins manage legal documents" on public.legal_documents for all to authenticated
using(public.has_permission('legal.publish')) with check(public.has_permission('legal.publish'));
drop policy if exists "admins can read integration settings" on public.integration_settings;
create policy "admins can read integration settings" on public.integration_settings for select to authenticated using(public.has_permission('integrations.view'));
drop policy if exists "admins can write integration settings" on public.integration_settings;
create policy "admins can write integration settings" on public.integration_settings for all to authenticated using(public.has_permission('integrations.manage')) with check(public.has_permission('integrations.manage'));
drop policy if exists "admins can write runtime settings" on public.public_runtime_settings;
create policy "admins can write runtime settings" on public.public_runtime_settings for all to authenticated using(public.has_permission('integrations.manage')) with check(public.has_permission('integrations.manage'));
drop policy if exists "admins can write site content" on public.site_content;
create policy "admins can write site content" on public.site_content for update to authenticated
using(public.has_permission('website.publish') or public.has_permission('agency.manage'))
with check(public.has_permission('website.publish') or public.has_permission('agency.manage'));

create or replace function public.guard_site_content_access()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null or public.is_admin() then return new; end if;
    if (new.payload->'company' is distinct from old.payload->'company' or new.payload->'agents' is distinct from old.payload->'agents')
        and not public.has_permission('agency.manage') then raise exception 'Agency publishing access is required.'; end if;
    if new.payload->'pages' is distinct from old.payload->'pages' and not public.has_permission('website.publish') then
        raise exception 'Website publishing access is required.';
    end if;
    if (new.payload - 'company' - 'agents' - 'pages') is distinct from (old.payload - 'company' - 'agents' - 'pages') then
        raise exception 'Only the owner can change other shared content.';
    end if;
    return new;
end $$;
drop trigger if exists site_content_access_guard on public.site_content;
create trigger site_content_access_guard before update on public.site_content for each row execute function public.guard_site_content_access();

-- Change only the authorization gates of the installed workflows, preserving content logic.
-- Refuse unknown definitions rather than silently leaving a legacy permission bypass.
do $$
declare spec record; definition text; updated text; gate text; assignment_gate text;
begin
    for spec in select * from (values
        ('public.request_changes(uuid,text)','articles.review'),
        ('public.assign_draft(uuid,uuid,text)','articles.review'),
        ('public.create_draft_from_article(uuid,uuid,text)','articles.edit'),
        ('public.publish_draft(uuid)','articles.publish'),
        ('public.get_analytics_report(integer)','analytics.view')
    ) as actions(signature,permission) loop
        definition := pg_get_functiondef(spec.signature::regprocedure);
        gate := format('if not public.has_permission(%L) then',spec.permission);
        if spec.signature = 'public.create_draft_from_article(uuid,uuid,text)' then
            gate := 'if not (public.has_permission(''articles.edit'') or (public.has_permission(''articles.review'') and p_assignee is not null)) then';
        end if;
        updated := replace(definition,'if not public.is_admin() then',gate);
        if updated = definition and position(gate in definition) = 0 then
            raise exception 'Unexpected authorization definition for %; no changes applied.',spec.signature;
        end if;
        updated := replace(updated, 'active and role = ''author''', 'active and (is_owner or ''articles.edit'' = any(permissions))');
        if spec.signature = 'public.create_draft_from_article(uuid,uuid,text)' then
            assignment_gate := 'if p_assignee is not null and not public.has_permission(''articles.review'') then raise exception ''Article assignment access required.''; end if;';
            if position(assignment_gate in updated) = 0 then
                updated := overlay(updated placing ('begin' || E'\n    ' || assignment_gate) from position('begin' in updated) for 5);
            end if;
        end if;
        execute updated;
    end loop;
    for spec in select * from (values ('public.submit_draft(uuid)'),('public.withdraw_draft(uuid)')) as actions(signature) loop
        definition := pg_get_functiondef(spec.signature::regprocedure);
        definition := replace(definition, 'public.is_author() and (d.author_id', 'public.has_permission(''articles.submit'') and (d.author_id');
        definition := replace(definition, 'where role = ''admin'' and active loop', 'where active and (is_owner or ''articles.review''=any(permissions) or ''articles.publish''=any(permissions)) loop');
        gate := 'if not public.has_permission(''articles.submit'') then raise exception ''Article submission access required.''; end if;';
        if position(gate in definition) = 0 then
            if position('begin' in definition) = 0 then raise exception 'Unexpected workflow definition.'; end if;
            definition := overlay(definition placing ('begin' || E'\n    ' || gate) from position('begin' in definition) for 5);
        end if;
        execute definition;
    end loop;
end $$;

-- A view permission must never be sufficient to impersonate an owner.
drop policy if exists "users read own profile" on public.profiles;
create policy "users read own profile" on public.profiles for select to authenticated
using(id=auth.uid() or public.is_admin());

create or replace function public.list_article_assignees()
returns jsonb language plpgsql stable security definer set search_path = public
as $$
begin
    if not public.has_permission('articles.review') then raise exception 'Article review access is required.'; end if;
    return coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'email',email,'role_title',role_title))
        from public.profiles where active and (is_owner or 'articles.edit'=any(permissions))), '[]'::jsonb);
end $$;
revoke all on function public.list_article_assignees() from public,anon;
grant execute on function public.list_article_assignees() to authenticated;

commit;
