export function application({db: db, BackendError: BackendError}) {
    const STATUSES = [ "new", "noanswer", "callback", "talk", "interested", "refused" ];
    const fail = (code, status) => {
        throw new BackendError(code, status);
    };
    const rows = result => {
        if (result && result.error) fail(result.error.code, result.error.status);
        return result && result.data || [];
    };
    async function body(request, maxBytes) {
        const type = (request.headers.get("content-type") || "").toLowerCase();
        if (!type.startsWith("application/json")) fail("invalid_input", 400);
        const reader = request.body && request.body.getReader();
        if (!reader) fail("invalid_input", 400);
        let size = 0;
        const chunks = [];
        try {
            for (;;) {
                const {done: done, value: value} = await reader.read();
                if (done) break;
                size += value.length;
                if (size > maxBytes) {
                    await reader.cancel();
                    fail("payload_too_large", 413);
                }
                chunks.push(value);
            }
        } finally {
            reader.releaseLock();
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.length;
        }
        try {
            return JSON.parse(new TextDecoder("utf-8", {
                fatal: true
            }).decode(bytes));
        } catch (error) {
            fail("invalid_input", 400);
        }
    }
    function clean(value, max, keepWhitespace) {
        if (value == null) return "";
        if (typeof value !== "string") fail("invalid_input", 400);
        const text = value.replace(/\u0000/g, "");
        return (keepWhitespace ? text : text.trim()).slice(0, max);
    }
    function markRow(id, status, note, callback, author, updatedAt) {
        return {
            lead_id: id,
            status: status,
            note: note,
            callback: callback,
            author: author,
            updated_at: updatedAt
        };
    }
    async function audit(leadId, author, before, after) {
        const events = [];
        if (before.status !== after.status) events.push([ "status", after.status ]);
        if (before.note !== after.note) events.push([ "note", after.note ]);
        if (before.callback !== after.callback) events.push([ "callback", after.callback ]);
        for (const [change, value] of events) {
            try {
                const result = await db.from("lead_events").insert({
                    lead_id: leadId,
                    author: author,
                    change: change,
                    value: String(value == null ? "" : value).slice(0, 500)
                });
                if (result && result.error) {}
            } catch (error) {}
        }
    }
    return async ctx => {
        const request = ctx.request;
        const pathname = new URL(request.url).pathname;
        const match = pathname.match(/^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$/);
        if (!match) fail("not_found", 404);
        const path = match[1] || "/";
        if (path === "/api/health" && request.method === "GET") {
            return Response.json({
                ok: true
            });
        }
        if (path === "/api/marks" && request.method === "GET") {
            const marks = [];
            for (const status of STATUSES) {
                const part = rows(await db.from("lead_marks").select("lead_id,status,note,callback,author,updated_at").eq("status", status).order("updated_at", {
                    ascending: false
                }).limit(1e3));
                marks.push(...part);
            }
            return Response.json({
                marks: marks
            });
        }
        if (path === "/api/marks" && request.method === "POST") {
            const input = await body(request, 32768);
            const leadId = Number(input && input.leadId);
            if (!Number.isInteger(leadId) || leadId < 1 || leadId > 1e6) fail("invalid_input", 400);
            const status = input && input.status;
            if (STATUSES.indexOf(status) === -1) fail("invalid_input", 400);
            const note = clean(input && input.note, 8e3, true);
            const callback = clean(input && input.callback, 64);
            if (callback && Number.isNaN(Date.parse(callback))) fail("invalid_input", 400);
            const author = clean(input && input.author, 60) || "менеджер";
            const now = (new Date).toISOString();
            const existing = rows(await db.from("lead_marks").select("status,note,callback").eq("lead_id", leadId).limit(1));
            let saved;
            if (existing.length) {
                saved = rows(await db.from("lead_marks").update({
                    status: status,
                    note: note,
                    callback: callback,
                    author: author,
                    updated_at: now
                }).eq("lead_id", leadId).select("lead_id,status,note,callback,author,updated_at"));
                await audit(leadId, author, existing[0], {
                    status: status,
                    note: note,
                    callback: callback
                });
            } else {
                const inserted = rows(await db.from("lead_marks").insertIfAbsent(markRow(leadId, status, note, callback, author, now), {
                    onConflict: "lead_id"
                }).select("lead_id,status,note,callback,author,updated_at"));
                if (inserted.length) {
                    saved = inserted;
                    await audit(leadId, author, {}, {
                        status: status,
                        note: note,
                        callback: callback
                    });
                } else {
                    saved = rows(await db.from("lead_marks").update({
                        status: status,
                        note: note,
                        callback: callback,
                        author: author,
                        updated_at: now
                    }).eq("lead_id", leadId).select("lead_id,status,note,callback,author,updated_at"));
                    await audit(leadId, author, {}, {
                        status: status,
                        note: note,
                        callback: callback
                    });
                }
            }
            return Response.json({
                mark: saved[0] || null
            });
        }
        if (path === "/api/marks/reset" && request.method === "POST") {
            let author = "менеджер";
            try {
                const input = await body(request, 1024);
                author = clean(input && input.author, 60) || author;
            } catch (error) {
                if (!(error instanceof BackendError)) throw error;
            }
            const now = (new Date).toISOString();
            rows(await db.from("lead_marks").update({
                status: "new",
                note: "",
                callback: "",
                author: author,
                updated_at: now
            }));
            try {
                const result = await db.from("lead_events").insert({
                    lead_id: 0,
                    author: author,
                    change: "reset",
                    value: "все отметки"
                });
                if (result && result.error) {}
            } catch (error) {}
            return Response.json({
                ok: true,
                author: author,
                updated_at: now
            });
        }
        fail("not_found", 404);
    };
}
