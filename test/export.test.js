const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync("export.js", "utf8");
const id = "12345678-1234-1234-1234-123456789abc";

function run({ hostname = "chatgpt.com", pathname = "/c/" + id, token = "test-token", conversation, source = script } = {}) {
    const calls = [];
    const downloads = [];
    const revoked = [];
    let blob;
    const link = {
        click() { downloads.push({ name: this.download, href: this.href }); },
        remove() {}
    };
    const data = conversation || {
        title: "Trip: <notes>",
        current_node: "assistant",
        mapping: {
            assistant: {
                parent: "tool",
                message: { author: { role: "assistant" }, content: { content_type: "text", parts: ["Hello."] } }
            },
            tool: {
                parent: "user",
                message: { author: { role: "tool" }, content: { content_type: "text", parts: ["secret"] } }
            },
            user: {
                parent: null,
                message: { author: { role: "user" }, content: { content_type: "multimodal_text", parts: ["Hi", { content_type: "image" }] } }
            }
        }
    };
    const context = {
        location: { hostname, pathname },
        fetch: async (url, options) => {
            calls.push({ url, options });
            return { ok: true, json: async () => url === "/api/auth/session" ? { accessToken: token } : data };
        },
        Blob,
        URL: {
            createObjectURL(value) { blob = value; return "blob:test"; },
            revokeObjectURL(value) { revoked.push(value); }
        },
        document: {
            createElement() { return link; },
            body: { appendChild() {} }
        },
        setTimeout(callback) { callback(); },
        console: { log() {} }
    };
    return { promise: vm.runInNewContext(source, context), calls, downloads, revoked, get blob() { return blob; } };
}

function bookmarkletSource(format) {
    const page = fs.readFileSync("bookmarklet.html", "utf8");
    const links = [...page.matchAll(/<a href="(javascript:[^"]+)">Export ChatGPT (Markdown|JSON)<\/a>/g)];
    assert.equal(links.length, 2);
    const link = links.find(match => match[2].toLowerCase() === format);
    return decodeURIComponent(link[1].slice("javascript:".length));
}

test("exports the selected branch and filters non-visible roles", async () => {
    const result = run();
    await result.promise;
    assert.equal(result.calls.length, 2);
    assert.equal(result.calls[1].url, "/backend-api/conversation/" + id);
    assert.equal(result.calls[1].options.headers.Authorization, "Bearer test-token");
    assert.equal(result.downloads[0].name, "Trip_ _notes_.md");
    assert.equal(result.revoked[0], "blob:test");
    const markdown = await result.blob.text();
    assert.match(markdown, /^# Trip: \\<notes\\>/);
    assert.match(markdown, /## User\n\nHi\n\[Attachment: image\]/);
    assert.match(markdown, /## Assistant\n\nHello\./);
    assert.doesNotMatch(markdown, /secret/);
});

test("rejects unrelated pages before any request", async () => {
    const result = run({ hostname: "example.com" });
    await assert.rejects(result.promise, /Open a conversation/);
    assert.equal(result.calls.length, 0);
});

test("rejects missing sessions", async () => {
    const result = run({ token: null });
    await assert.rejects(result.promise, /No authenticated/);
    assert.equal(result.calls.length, 1);
});

test("rejects incomplete conversation data", async () => {
    const result = run({ conversation: { current_node: "missing", mapping: {} } });
    await assert.rejects(result.promise, /Unexpected conversation data/);
    assert.equal(result.downloads.length, 0);
});

test("rejects cycles in the selected branch", async () => {
    const result = run({ conversation: {
        title: "Loop",
        current_node: "a",
        mapping: { a: { parent: "a", message: null } }
    } });
    await assert.rejects(result.promise, /cyclic conversation data/);
    assert.equal(result.downloads.length, 0);
});

test("JSON bookmarklet preserves the complete response", async () => {
    const conversation = {
        title: "Investigation", current_node: "missing", metadata: { source: "api" },
        mapping: {
            alternate: { message: { author: { role: "developer" }, content: { parts: ["instruction"] } } },
            hidden: { message: { author: { role: "assistant" }, metadata: { is_visually_hidden_from_conversation: true } } },
            tool: { message: { author: { role: "tool" }, content: { parts: ["tool result"] } } }
        }
    };
    const result = run({ conversation, source: bookmarkletSource("json") });
    await result.promise;
    assert.equal(result.downloads[0].name, "Investigation.json");
    assert.equal(result.blob.type, "application/json");
    assert.deepEqual(JSON.parse(await result.blob.text()), conversation);
});

test("Markdown bookmarklet uses the selected branch", async () => {
    const result = run({ source: bookmarkletSource("markdown") });
    await result.promise;
    assert.equal(result.downloads[0].name, "Trip_ _notes_.md");
    assert.equal(result.blob.type, "text/markdown;charset=utf-8");
    assert.doesNotMatch(await result.blob.text(), /secret/);
});
