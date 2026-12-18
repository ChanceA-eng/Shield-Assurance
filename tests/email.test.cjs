const assert = require("node:assert/strict");
const { test } = require("node:test");

async function withEmail(run) {
    const keys = ["RESEND_API_KEY", "RESEND_FROM_EMAIL", "RESEND_REPLY_TO", "RESEND_SENDING_ENABLED", "SUPABASE_URL", "SUPABASE_SECRET_KEY", "SITE_URL"];
    const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    const fetch = global.fetch;
    Object.assign(process.env, {
        RESEND_API_KEY: "test-key", RESEND_FROM_EMAIL: "Shield <sender@example.org>",
        RESEND_REPLY_TO: "office@example.org", RESEND_SENDING_ENABLED: "true",
        SUPABASE_URL: "https://project.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_test",
        SITE_URL: "https://www.shield-assurance.com"
    });
    try { await run(); }
    finally {
        global.fetch = fetch;
        for (const key of keys) {
            if (saved[key] === undefined) delete process.env[key];
            else process.env[key] = saved[key];
        }
    }
}

function response() {
    return {
        code: 200, setHeader() {},
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

test("Resend transport uses native fields, reply-to, timeout and message IDs", async () => withEmail(async () => {
    const { sendEmail } = await import("../lib/email.js");
    global.fetch = async (url, init) => {
        assert.equal(url, "https://api.resend.com/emails");
        assert.equal(init.headers.Authorization, "Bearer test-key");
        assert.ok(init.signal instanceof AbortSignal);
        assert.deepEqual(JSON.parse(init.body), {
            from: "Shield <sender@example.org>", to: ["recipient@example.org"],
            reply_to: "office@example.org", subject: "Subject", text: "Body"
        });
        return Response.json({ id: "message-id" });
    };
    assert.deepEqual(await sendEmail({ to: "recipient@example.org", subject: "Subject", text: "Body" }), { id: "message-id" });
}));

test("Resend misconfiguration, rejection and unconfirmed acceptance are explicit failures", async () => withEmail(async () => {
    const { sendEmail } = await import("../lib/email.js");
    let calls = 0;
    global.fetch = async () => { calls++; return Response.json({}); };
    process.env.RESEND_SENDING_ENABLED = "false";
    await assert.rejects(sendEmail({}), /not configured/);
    process.env.RESEND_SENDING_ENABLED = "true";
    delete process.env.RESEND_FROM_EMAIL;
    await assert.rejects(sendEmail({}), /not configured/);
    assert.equal(calls, 0);
    process.env.RESEND_FROM_EMAIL = "sender@example.org";
    await assert.rejects(sendEmail({}), /Acceptance is unconfirmed/);
    global.fetch = async () => new Response("sensitive provider diagnostics", { status: 429 });
    await assert.rejects(sendEmail({}), error => /Resend error 429/.test(error.message) && !error.message.includes("sensitive"));
}));

test("saved-request resume email uses Resend and records sending only after acceptance", async () => withEmail(async () => {
    const handler = (await import("../api/ad-lead-drafts.js")).default;
    for (const accepted of [true, false]) {
        let recorded = false, mail = null;
        global.fetch = async (url, init = {}) => {
            if (url === "https://api.resend.com/emails") {
                mail = JSON.parse(init.body);
                return accepted ? Response.json({ id: "resume-id" }) : new Response(null, { status: 403 });
            }
            if (init.method === "PATCH") recorded = true;
            return Response.json([]);
        };
        const res = response();
        await handler({ method: "POST", headers: {}, body: {
            action: "send-link", kind: "business", token: "a".repeat(64),
            email: "visitor@example.org", draft: {}
        } }, res);
        assert.equal(res.code, accepted ? 200 : 500);
        assert.equal(recorded, accepted);
        assert.deepEqual(mail.to, ["visitor@example.org"]);
        assert.match(mail.text, /https:\/\/www\.shield-assurance\.com\/business-coverage\/\?resume=a{64}/);
    }
}));

test("article notifications use Resend and cannot report failed sends or recording as success", async () => withEmail(async () => {
    const handler = (await import("../api/notify-article-event.js")).default;
    const id = "11111111-1111-4111-8111-111111111111";
    const claims = Buffer.from(JSON.stringify({ iss: "https://project.supabase.co/auth/v1" })).toString("base64url");
    for (const failure of [null, "send", "record", "notifications", "recipients"]) {
        let recorded = false, sent = false;
        global.fetch = async (url, init = {}) => {
            if (url.endsWith("/auth/v1/user")) return Response.json({ id: "owner" });
            if (url.includes("/profiles?")) return failure === "recipients"
                ? new Response(null, { status: 500 })
                : Response.json([{ id: "member", email: "member@example.org" }]);
            if (url === "https://api.resend.com/emails") {
                sent = true;
                const mail = JSON.parse(init.body);
                assert.deepEqual(mail.to, ["member@example.org"]);
                assert.equal(mail.subject, "Article ready");
                return failure === "send" ? new Response(null, { status: 403 }) : Response.json({ id: "article-id" });
            }
            if (init.method === "PATCH") {
                recorded = true;
                return new Response(null, { status: failure === "record" ? 500 : 204 });
            }
            if (url.includes("/notifications?")) return failure === "notifications"
                ? new Response(null, { status: 500 })
                : Response.json([{ id, user_id: "member", title: "Article ready", body: "Review it" }]);
            throw new Error("Unexpected request");
        };
        const res = response();
        await handler({ method: "POST", headers: { authorization: `Bearer header.${claims}.signature` }, body: { notificationIds: [id] } }, res);
        const loadFailed = failure === "notifications" || failure === "recipients";
        assert.equal(sent, !loadFailed);
        assert.equal(recorded, !loadFailed && failure !== "send");
        assert.equal(res.code, failure ? 502 : 200);
        if (loadFailed) {
            assert.match(res.body.error, /No emails were sent/);
        } else {
            assert.equal(res.body.ok, !failure);
            assert.equal(res.body.sent, failure === "send" ? 0 : 1);
        }
    }
}));
