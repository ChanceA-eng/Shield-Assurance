const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const secret = "s".repeat(40);
const source = fs.readFileSync(path.join(__dirname, "..", "lib", "crm-sso.js"), "utf8")
    .replace(/^import .*;\r?$/gm, "").replace(/export function/g, "function");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const sign = (claims, key = secret) => {
    const now = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(JSON.stringify({ iss: "shield-crm", aud: "shield-website-admin", sub: "crm-user", email: "Agent@Example.org", iat: now, exp: now + 60, jti: "abcdefghijklmnopqrstuv", ...claims })).toString("base64url");
    return `v1.${payload}.${crypto.createHmac("sha256", key).update(`v1.${payload}`).digest("base64url")}`;
};

function harness({ profile = { id: "site-user", active: true }, fresh = true } = {}) {
    const requests = [];
    const fetch = async (url, options = {}) => {
        requests.push({ url, body: options.body ? JSON.parse(options.body) : undefined });
        if (url.includes("reserve_account_email")) return json(fresh);
        if (url.includes("profiles?email=")) return json(profile ? [profile] : []);
        if (url.includes("generate_link")) return json({ id: "site-user", hashed_token: "one-time-hash" });
        if (url.endsWith("/account_audit")) return new Response(null, { status: 201 });
        throw new Error(`Unexpected request: ${url}`);
    };
    const { crmSsoHandler } = vm.runInNewContext(`${source}\n({ crmSsoHandler });`, {
        createHash: crypto.createHash, createHmac: crypto.createHmac, randomBytes: crypto.randomBytes, timingSafeEqual: crypto.timingSafeEqual,
        Buffer, URLSearchParams, fetch, console: { error() {} },
        process: { env: { SUPABASE_URL: "https://project.invalid", SUPABASE_SERVICE_ROLE_KEY: "service-key", CRM_SSO_SECRET: secret } }
    });
    const handler = crmSsoHandler();
    const run = async (token, origin = "https://shield-assurance-crm.vercel.app") => {
        const result = { headers: {} };
        await handler({ method: "POST", headers: { origin }, body: { token } }, {
            set statusCode(code) { result.status = code; },
            setHeader(name, value) { result.headers[name.toLowerCase()] = value; },
            end(body = "") { result.body = body; }
        });
        return result;
    };
    return { requests, run };
}

test("a signed CRM handoff signs the matching active website account in once", async () => {
    const { requests, run } = harness();
    const result = await run(sign());
    assert.equal(result.status, 200);
    assert.match(result.body, /shield-crm-sso/);
    assert.match(result.body, /one-time-hash/);
    assert.match(result.headers["content-security-policy"], /script-src 'nonce-/);
    assert.ok(requests.some(request => request.url.includes("profiles?email=eq.agent%40example.org")));
    assert.deepEqual(requests.find(request => request.url.includes("generate_link")).body, { type: "magiclink", email: "agent@example.org" });
});

test("forged, expired, replayed, or cross-origin handoffs never create a sign-in link", async () => {
    const cases = [
        [harness(), sign({}, "x".repeat(40)), undefined, "expired"],
        [harness(), sign({ exp: Math.floor(Date.now() / 1000) - 1 }), undefined, "expired"],
        [harness({ fresh: false }), sign(), undefined, "expired"],
        [harness(), sign(), "https://attacker.example", "expired"],
        [harness({ profile: { id: "site-user", active: false } }), sign(), undefined, "no-access"],
        [harness({ profile: null }), sign(), undefined, "no-access"]
    ];
    for (const [{ requests, run }, token, origin, reason] of cases) {
        const result = await run(token, origin);
        assert.equal(result.status, 303);
        assert.equal(result.headers.location, `/admin/?sso=${reason}`);
        assert.ok(!requests.some(request => request.url.includes("generate_link")));
    }
});
