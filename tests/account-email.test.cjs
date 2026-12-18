const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const access = require("../access-control.js");
const { createHash } = require("node:crypto");
const source = fs.readFileSync(path.join(__dirname, "..", "lib", "account-email.js"), "utf8")
    .replace(/^import .*;\r?$/gm, "").replace("export function accountEmailHandler", "function accountEmailHandler");
const emailSource = fs.readFileSync(path.join(__dirname, "..", "lib", "email.js"), "utf8")
    .replace(/export /g, "");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
function harness({ recoveryOnly = false, existing = null, owner = true, mailStatus = 202, rateAllowed = true, auditFails = false } = {}) {
    const requests = [];
    const logs = [];
    const fetch = async (url, options = {}) => {
        requests.push({ url, options, body: options.body ? JSON.parse(options.body) : undefined });
        if (url.endsWith("/auth/v1/user")) return json({ id: "owner-id" });
        if (url.includes("profiles?id=")) return json([{ id: "owner-id", is_owner: owner, active: true }]);
        if (url.includes("profiles?email=")) return json(existing ? [existing] : []);
        if (url.includes("reserve_account_email")) return json(rateAllowed);
        if (url.includes("generate_link?")) return json({ id: existing?.id || "new-id", hashed_token: "do-not-log-this-token" });
        if (url.endsWith("/profiles")) return new Response(null, { status: 201 });
        if (url.endsWith("/account_audit")) {
            if (auditFails && JSON.parse(options.body).action === "email_provider_accepted") return json({ message: "Audit failed" }, 500);
            return new Response(null, { status: 201 });
        }
        if (url.includes("api.resend.com")) return json({ id: "provider-id" }, mailStatus);
        throw new Error(`Unexpected request: ${url}`);
    };
    const handler = vm.runInNewContext(`${emailSource}\n${source}\naccountEmailHandler;`, {
        access, createHash, fetch, AbortSignal, process: { env: {
            SUPABASE_URL: "https://project.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
            RESEND_API_KEY: "test-mail-key", RESEND_FROM_EMAIL: "sender@example.org"
        } }, console: { error: (...args) => logs.push(args) }
    })({ recoveryOnly });
    const run = async (body, headers = { origin: "https://www.shield-assurance.com", authorization: "Bearer owner-token" }) => {
        const result = {};
        const res = {
            setHeader() {}, status(code) { result.status = code; return this; },
            json(value) { result.body = value; return this; }, end() { return this; }
        };
        await handler({ method: "POST", headers, body, socket: { remoteAddress: "127.0.0.1" } }, res);
        return result;
    };
    return { run, requests, logs };
}

test("only the active owner can invite, and unsupported grants cannot create an account", async () => {
    const denied = harness({ owner: false });
    assert.equal((await denied.run({ email: "member@example.org" })).status, 403);
    assert.equal(denied.requests.some(request => request.url.includes("generate_link")), false);
    const invalid = harness();
    assert.equal((await invalid.run({ email: "member@example.org", permissions: ["team.manage"] })).status, 400);
    assert.equal(invalid.requests.some(request => request.url.includes("generate_link")), false);
});

test("invitations default to no grants and send a canonical one-time setup link as plain text", async () => {
    const h = harness();
    const result = await h.run({ email: "member@example.org", fullName: "Member", roleTitle: "My custom role", redirectTo: "http://localhost:3000" });
    assert.equal(result.status, 200);
    assert.equal(result.body.status, "provider_accepted");
    const profile = h.requests.find(request => request.url.endsWith("/profiles")).body;
    assert.deepEqual(profile.permissions, []);
    assert.equal(profile.role_title, "My custom role");
    assert.equal(profile.role, "author");
    assert.equal(profile.is_owner, undefined);
    const mail = h.requests.find(request => request.url.includes("api.resend.com")).body;
    assert.match(mail.text, /https:\/\/www\.shield-assurance\.com\/admin\/\?auth=invite#token_hash=do-not-log-this-token/);
    assert.doesNotMatch(mail.text, /localhost/);
    assert.equal(mail.html, undefined);
    const audit = h.requests.filter(request => request.url.endsWith("/account_audit")).at(-1).body;
    assert.equal(audit.action, "email_provider_accepted");
    assert.equal(audit.details.provider, "resend");
    assert.equal(audit.details.message_id, "provider-id");
    assert.doesNotMatch(JSON.stringify(h.logs), /do-not-log-this-token|test-service-key|test-mail-key/);
});

test("public recovery does not create unknown accounts or disclose membership, and is rate limited", async () => {
    const unknown = harness({ recoveryOnly: true });
    const result = await unknown.run({ email: "unknown@example.org" }, {});
    assert.equal(result.status, 200);
    assert.equal(unknown.requests.some(request => request.url.includes("generate_link")), false);
    const active = harness({ recoveryOnly: true, existing: { id: "member-id", active: true } });
    const sent = await active.run({ email: "member@example.org" }, {});
    assert.equal(JSON.stringify(sent.body), JSON.stringify(result.body));
    const generated = active.requests.find(request => request.url.includes("generate_link"));
    assert.equal(generated.body.type, "recovery");
    assert.match(active.requests.find(request => request.url.includes("api.resend.com")).body.text, /\?auth=recovery#token_hash=/);
    const blocked = harness({ recoveryOnly: true, rateAllowed: false });
    assert.equal((await blocked.run({ email: "member@example.org" }, {})).status, 429);
});

test("rejected email is an explicit failure, not delivery; accepted mail with failed audit warns against immediate retry", async () => {
    const rejected = harness({ existing: { id: "member-id", active: true }, mailStatus: 403 });
    const result = await rejected.run({ email: "member@example.org", action: "reset" });
    assert.equal(result.status, 502);
    assert.match(result.body.error, /provider rejected/);
    assert.equal(rejected.requests.filter(request => request.url.endsWith("/account_audit")).at(-1).body.action, "email_failed");
    const accepted = harness({ existing: { id: "member-id", active: true }, auditFails: true });
    const failure = await accepted.run({ email: "member@example.org", action: "resend" });
    assert.match(failure.body.error, /accepted.*Do not retry/);
});
