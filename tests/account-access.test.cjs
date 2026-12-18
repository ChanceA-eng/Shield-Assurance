const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PGlite } = require("@electric-sql/pglite");
const access = require("../access-control.js");
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const owner = "10000000-0000-4000-8000-000000000001";
const member = "10000000-0000-4000-8000-000000000002";

test("custom labels never grant owner authority; permissions require active access and normalize view dependencies", () => {
    assert.equal(access.can({ active: true, role: "admin", role_title: "Owner", permissions: [] }, "leads.view"), false);
    for (const key of access.keys) assert.equal(access.can({ active: true, is_owner: true }, key), true);
    assert.equal(access.can({ active: false, is_owner: true }, "leads.view"), false);
    assert.deepEqual(access.normalize(["leads.edit"]), ["leads.edit", "leads.view"]);
    assert.throws(() => access.normalize(["team.manage"]), /supported/);
    assert.equal(access.canPanel({ active: true, permissions: ["legal.view"] }, "agency-settings"), true);
    assert.equal(access.canPanel({ active: true, permissions: ["website.view"] }, "landing-pages"), true);
    assert.equal(access.canPanel({ active: true, permissions: ["analytics.view"] }, "landing-pages"), false);
    assert.equal(access.canPanel({ active: true, permissions: access.keys }, "team"), false);
});

test("permission UI handles dynamic dialogs and restores granted actions without hiding permitted resource access", () => {
    const make = dataset => ({
        dataset, inert: false, disabled: false, title: "", hiddenByAccess: false,
        toggleAttribute(_name, value) { this.hiddenByAccess = value; }, hasAttribute() { return false; }
    });
    const resourceNav = make({ adminPanelTarget: "resources" });
    const teamNav = make({ adminPanelTarget: "team" });
    const resourceAdd = make({});
    const leadSave = make({});
    const publish = make({});
    const body = {};
    let observed;
    let profile = { active: true, permissions: ["resources.view", "leads.view"] };
    const window = { ShieldAccess: access };
    vm.runInNewContext(read("admin/access-ui.js"), {
        window, MutationObserver: class { observe(target) { observed = target; } },
        document: {
            body, getElementById: () => publish,
            querySelectorAll(selector) {
                if (selector === "[data-admin-panel-target]") return [resourceNav, teamNav];
                if (selector.includes("#resource-new")) return [resourceAdd];
                if (selector.includes("[data-detail-action=save]")) return [leadSave];
                return [];
            }
        }
    });
    const ui = window.ShieldAccessUI.initialize(() => profile);
    ui.apply();
    assert.equal(observed, body);
    assert.equal(resourceNav.hiddenByAccess, false);
    assert.equal(teamNav.hiddenByAccess, true);
    assert.equal(resourceAdd.disabled, true);
    assert.equal(leadSave.inert, true);
    assert.equal(publish.disabled, true);
    profile = { active: true, is_owner: true };
    ui.apply();
    assert.equal(teamNav.hiddenByAccess, false);
    assert.equal(resourceAdd.disabled, false);
    assert.equal(leadSave.inert, false);
    assert.equal(publish.disabled, false);
});

test("actual PostgreSQL migration preserves owner access and enforces grants, lifecycle facts and revocation", async t => {
    const db = new PGlite();
    t.after(() => db.close());
    await db.exec(`
        create role anon; create role authenticated; create role service_role bypassrls;
        create schema auth;
        create table auth.users(id uuid primary key,email text,encrypted_password text default '',created_at timestamptz default now(),invited_at timestamptz,email_confirmed_at timestamptz,last_sign_in_at timestamptz);
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;
        insert into auth.users(id,email) values('${owner}','camani@shield-assurance.com'),('${member}','member@example.org');
    `);
    await db.exec(read("supabase-schema.sql").replace("create extension if not exists pgcrypto;", ""));
    await db.exec(read("analytics-schema.sql"));
    await db.exec("grant usage on schema public,auth to authenticated,anon; grant select,insert,update,delete on all tables in schema public to authenticated;");
    await db.exec(read("account-access-schema.sql"));
    await db.exec(read("account-access-schema.sql"));
    await db.exec(`
        insert into public.profiles(id,email,role,role_title) values('${member}','member@example.org','author','Custom assistant');
    `);
    const as = async (id, sql) => {
        await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${id}',false);`);
        try { return await db.query(sql); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub','',false);"); }
    };
    assert.equal((await as(owner, "select public.is_admin() as owner,public.has_permission('arbitrary.action') as allowed")).rows[0].allowed, true);
    assert.equal((await as(member, "select public.is_admin() as owner")).rows[0].owner, false);
    await assert.rejects(as(member, "select public.get_team_accounts()"), /Only the owner/);
    assert.equal((await as(member, `update public.profiles set permissions=array['leads.view'] where id='${member}' returning id`)).rows.length, 0);
    await assert.rejects(as(owner, `update public.profiles set is_owner=false where id='${owner}'`), /permission denied/);
    await assert.rejects(as(owner, `update public.profiles set active=false where id='${owner}'`), /Owner access/);
    await assert.rejects(db.exec(`insert into public.profiles(id,email,role,is_owner) values(gen_random_uuid(),'extra@example.org','admin',true)`), /Additional owners/);
    await as(owner, `update public.profiles set permissions=array['leads.view','website.publish','articles.view','articles.edit','articles.submit'],role_title='Account assistant' where id='${member}'`);
    assert.equal((await as(member, "select public.has_permission('leads.view') as allowed")).rows[0].allowed, true);
    assert.equal((await as(member, "select public.has_permission('leads.edit') as allowed")).rows[0].allowed, false);
    await assert.rejects(as(member, "select public.get_analytics_report(28)"), /Admin access required/);
    await assert.rejects(as(member, "select public.publish_draft(gen_random_uuid())"), /Only admins can publish/);
    await assert.rejects(as(member, "select public.assign_draft(gen_random_uuid(),auth.uid(),'')"), /Only admins can assign/);
    await as(member, `update public.site_content set payload=jsonb_set(payload,'{pages}','{"/":{"#heading":"Allowed"}}') where singleton_key='primary'`);
    await assert.rejects(as(member, `update public.site_content set payload=jsonb_set(payload,'{company}','{"officePhone":"not allowed"}') where singleton_key='primary'`), /Agency publishing/);
    const draft = (await as(member, `insert into public.article_drafts(author_id,slug,title,content_html) values(auth.uid(),'permission-test','Permission test','<p>Text</p>') returning id`)).rows[0].id;
    await as(member, `select public.submit_draft('${draft}')`);
    await as(owner, `update public.profiles set permissions=array['articles.view','articles.review','articles.publish','articles.edit'] where id='${member}'`);
    await as(member, `select public.request_changes('${draft}','Add detail')`);
    await as(member, `select public.publish_draft('${draft}')`);
    const live = (await db.query("select id from public.articles where slug='permission-test'")).rows[0].id;
    await as(owner, `update public.profiles set permissions=array['articles.view','articles.edit'] where id='${member}'`);
    await assert.rejects(as(member, `select public.create_draft_from_article('${live}','${owner}','Assign without review grant')`), /assignment access required/);
    await assert.rejects(as(member, "select public.list_article_assignees()"), /review access is required/);
    await as(owner, `update public.profiles set permissions=array['articles.view','articles.review'] where id='${member}'`);
    await as(member, `select public.create_draft_from_article('${live}','${owner}','Assigned for edits')`);
    const directory = (await as(member, "select public.list_article_assignees() as people")).rows[0].people;
    assert.equal(directory.length, 1);
    assert.equal(directory[0].id, owner);
    assert.equal(directory[0].permissions, undefined);
    assert.equal((await as(member, `select id from public.profiles where id='${owner}'`)).rows.length, 0);
    await assert.rejects(as(member, "select * from public.account_email_limits"), /permission denied/);
    await as(member, "select public.record_dashboard_visit()");
    await db.exec(`update auth.users set encrypted_password='test-hash',email_confirmed_at=now(),last_sign_in_at=now() where id='${member}'`);
    const report = (await as(owner, "select public.get_team_accounts() as accounts")).rows[0].accounts;
    const account = report.find(row => row.id === member);
    assert.ok(account.password_set_at && account.first_dashboard_at && account.last_sign_in_at && account.email_confirmed_at);
    assert.equal(account.password_configured, true);
    assert.equal(account.encrypted_password, undefined);
    await as(owner, `update public.profiles set permissions=array['articles.view','articles.publish'],active=false where id='${member}'`);
    assert.equal((await as(member, "select public.has_permission('articles.publish') as allowed")).rows[0].allowed, false);
    await assert.rejects(as(member, "select public.record_dashboard_visit()"), /access is unavailable/);
    await assert.rejects(as(member, `select public.publish_draft('${draft}')`), /Only admins can publish/);
    assert.ok((await db.query("select count(*)::int as n from public.account_audit")).rows[0].n >= 3);
    await db.exec("set role service_role");
    const first = await db.query("select public.reserve_account_email('hash',1,3600) as allowed");
    const second = await db.query("select public.reserve_account_email('hash',1,3600) as allowed");
    await db.exec("reset role");
    assert.equal(first.rows[0].allowed, true);
    assert.equal(second.rows[0].allowed, false);
});
