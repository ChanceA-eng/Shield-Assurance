const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "backend.js"), "utf8");

function harness({ url = "https://www.shield-assurance.com/admin/", user = { id: "member" }, storage = new Map(), verifyError, passwordError } = {}) {
    const calls = [];
    let callback;
    const auth = {
        onAuthStateChange(fn) { callback = fn; },
        getSession: async () => ({ data: { session: user ? { user } : null } }),
        verifyOtp: async payload => { calls.push(payload); return { data: { user }, error: verifyError }; },
        updateUser: async payload => { calls.push(payload); return { error: passwordError }; }
    };
    const window = {
        location: new URL(url),
        history: { replaceState(_state, _unused, relative) { window.location = new URL(relative, window.location); } },
        SHIELD_SUPABASE_CONFIG: { url: "https://project.invalid", anonKey: "test" },
        supabase: { createClient: () => ({ auth }) }, addEventListener() {}, setTimeout() {}
    };
    const sessionStorage = { setItem: (key, value) => storage.set(key, value), getItem: key => storage.get(key), removeItem: key => storage.delete(key) };
    vm.runInNewContext(source, { window, sessionStorage, URLSearchParams, console });
    return { api: window.ShieldBackend, window, storage, calls, authEvent: (event, session) => callback(event, session) };
}

test("invite callback removes the secret, verifies the one-time token and retains password creation across refresh", async () => {
    const h = harness({ url: "https://www.shield-assurance.com/admin/?auth=invite#token_hash=one-time-secret" });
    await h.api.initializeAccountAuth();
    assert.deepEqual(JSON.parse(JSON.stringify(h.calls)), [{ token_hash: "one-time-secret", type: "invite" }]);
    assert.equal(h.window.location.href, "https://www.shield-assurance.com/admin/");
    assert.equal(h.api.getPendingAuthType(), "invite");
    const refreshed = harness({ storage: h.storage });
    await refreshed.api.initializeAccountAuth();
    assert.equal(refreshed.api.getPendingAuthType(), "invite");
    const otherUser = harness({ storage: h.storage, user: { id: "other-member" } });
    await otherUser.api.initializeAccountAuth();
    assert.equal(otherUser.api.getPendingAuthType(), "");
    await refreshed.api.setPassword("a sufficiently long password");
    assert.equal(refreshed.api.getPendingAuthType(), "");
    assert.equal(h.storage.size, 0);
});

test("expired callbacks show explicit errors but do not permanently prevent signing in afterward", async () => {
    const h = harness({ url: "https://www.shield-assurance.com/admin/?auth=recovery#token_hash=expired", verifyError: new Error("expired") });
    await assert.rejects(h.api.initializeAccountAuth(), /invalid, expired, or already used/);
    await h.api.initializeAccountAuth();
    assert.equal(h.api.getPendingAuthType(), "");
    assert.equal(h.window.location.hash, "");
});

test("password update failure preserves recovery setup; sign-out clears setup state", async () => {
    const h = harness({ url: "https://www.shield-assurance.com/admin/?auth=recovery#token_hash=valid", passwordError: new Error("Password was rejected") });
    await h.api.initializeAccountAuth();
    await assert.rejects(h.api.setPassword("new password"), /Password was rejected/);
    assert.equal(h.api.getPendingAuthType(), "recovery");
    h.authEvent("SIGNED_OUT", null);
    assert.equal(h.api.getPendingAuthType(), "");
    assert.equal(h.storage.size, 0);
});

test("legacy invite links and Supabase recovery events also enter the password screen", async () => {
    const legacy = harness({ url: "https://www.shield-assurance.com/admin/#access_token=legacy&type=invite" });
    await legacy.api.initializeAccountAuth();
    assert.equal(legacy.api.getPendingAuthType(), "invite");
    const h = harness();
    h.authEvent("PASSWORD_RECOVERY", { user: { id: "member" } });
    assert.equal(h.api.getPendingAuthType(), "recovery");
});
