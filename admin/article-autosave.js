(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.ShieldArticleAutosave = factory();
})(typeof window !== "undefined" ? window : globalThis, function () {
    "use strict";
    const prefix = "shield-article-recovery:v1:";

    function recoveries(storage, userId) {
        const found = [];
        for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (!key.startsWith(prefix + userId + ":")) continue;
            const entry = JSON.parse(storage.getItem(key));
            if (entry?.version !== 1 || entry.userId !== userId || !entry.draft) throw new Error("An article recovery copy is invalid.");
            found.push({ ...entry, key });
        }
        return found.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    }

    function create(options) {
        const timers = options.timers || globalThis;
        const key = options.key || prefix + options.userId + ":" + options.clientId;
        let id = options.id || null;
        let expectedUpdatedAt = options.expectedUpdatedAt || null;
        let pending = null, revision = 0, timer = null, inFlight = null, stopped = false;
        let localSaved = true;

        const report = (message, error = false) => {
            if (!stopped) options.status(message, error);
        };
        const store = () => {
            try {
                options.storage.setItem(key, JSON.stringify(pending));
                localSaved = true;
            } catch (error) {
                localSaved = false;
                report("Browser recovery could not be saved. Keep this tab open until the cloud save succeeds. " + error.message, true);
            }
        };
        const schedule = () => {
            timers.clearTimeout(timer);
            timer = timers.setTimeout(() => { void flush(); }, options.delay ?? 1500);
        };
        const change = () => {
            if (stopped) return;
            revision++;
            pending = {
                version: 1, userId: options.userId, clientId: options.clientId,
                savedAt: new Date().toISOString(),
                draft: { ...options.capture(), id, createId: options.clientId, expectedUpdatedAt }
            };
            store();
            if (localSaved) report("Saved in this browser. Saving draft…");
            schedule();
        };
        const flush = async () => {
            timers.clearTimeout(timer);
            if (inFlight) {
                if (!(await inFlight)) return false;
                return pending && !stopped ? flush() : true;
            }
            if (!pending) return true;
            const sent = pending;
            const sentRevision = revision;
            inFlight = (async () => {
                try {
                    const saved = await options.save(sent.draft);
                    if (!saved?.id || !saved.updated_at) throw new Error("The draft save was not confirmed.");
                    id = saved.id;
                    expectedUpdatedAt = saved.updated_at;
                    if (revision === sentRevision) {
                        pending = null;
                        try {
                            options.storage.removeItem(key);
                            localSaved = true;
                        } catch (error) {
                            localSaved = false;
                            report("Draft saved to the cloud, but the old browser recovery copy could not be cleared. " + error.message, true);
                        }
                    } else {
                        pending.draft.id = id;
                        pending.draft.expectedUpdatedAt = expectedUpdatedAt;
                        store();
                    }
                    if (!stopped) options.saved(saved, revision !== sentRevision);
                    if (localSaved) report(pending ? "New changes saved in this browser. Saving draft…" : "Draft saved automatically. Not published.");
                    return true;
                } catch (error) {
                    report((localSaved ? "Cloud save failed; your browser recovery copy is retained. " : "Draft not saved. Keep this tab open. ") + error.message, true);
                    return false;
                } finally {
                    inFlight = null;
                }
            })();
            const ok = await inFlight;
            if (ok && pending && !stopped) return flush();
            return ok;
        };
        return {
            change, flush,
            stop() { stopped = true; timers.clearTimeout(timer); },
            get pending() { return Boolean(pending); },
            get localSaved() { return localSaved; }
        };
    }
    return { create, recoveries };
});
