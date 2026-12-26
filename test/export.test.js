const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync("export.js", "utf8");
const id = "12345678-1234-1234-1234-123456789abc";

function run({ hostname = "chatgpt.com", pathname = "/c/" + id, token = "test-token", conversation, source = script,
    pickerDocument, alert } = {}) {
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
        document: pickerDocument ? {
            ...pickerDocument,
            createElement: tag => tag === "a" ? link : pickerDocument.createElement(tag)
        } : {
            createElement() { return link; },
            body: { appendChild() {} }
        },
        alert,
        setTimeout(callback) { callback(); },
        console: { log() {} }
    };
    return { promise: vm.runInNewContext(source, context), calls, downloads, revoked, get blob() { return blob; } };
}

function bookmarkletSource(format) {
    const page = fs.readFileSync("bookmarklet.html", "utf8");
    const links = [...page.matchAll(/<a href="(javascript:[^"]+)">Export ChatGPT (Markdown|JSON|Range)<\/a>/g)];
    assert.equal(links.length, 3);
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

function branchedConversation() {
    function entry(id, parent, children, role, text, metadata = {}) {
        return {
            parent, children,
            message: { id, author: { role }, content: { content_type: "text", parts: [text] }, metadata }
        };
    }
    return {
        title: "Investigation", current_node: "tail", metadata: { source: "api" },
        mapping: {
            root: { parent: null, children: ["before"], message: null },
            before: entry("before-id", "root", ["start"], "user", "Before the range"),
            start: entry("start-id", "before", ["tool", "alternate"], "user", "First message"),
            tool: entry("tool-id", "start", ["hidden"], "tool", "Tool result"),
            hidden: entry("hidden-id", "tool", ["end"], "assistant", "Hidden message",
                { is_visually_hidden_from_conversation: true }),
            end: entry("end-id", "hidden", ["tail"], "assistant", "Last message"),
            tail: entry("tail-id", "end", [], "user", "After the range"),
            alternate: entry("alternate-id", "start", [], "assistant", "Alternate reply")
        }
    };
}

function rangeSource(format, from, to) {
    return script.replace(/\}\)\(\);\s*$/, `})(${JSON.stringify(format)}, ${JSON.stringify({ from, to })});`);
}

test("Markdown includes both endpoints and applies its visibility filters within the range", async () => {
    const result = run({ conversation: branchedConversation(), source: rangeSource("markdown", "start-id", "end-id") });
    await result.promise;
    assert.equal(result.downloads[0].name, "Investigation - range.md");
    assert.equal(await result.blob.text(), "# Investigation\n\n## User\n\nFirst message\n\n---\n\n## Assistant\n\nLast message\n");
});

test("JSON ranges retain full messages and trim branch links using mapping keys", async () => {
    const conversation = branchedConversation();
    const result = run({ conversation, source: rangeSource("json", "start-id", "end-id") });
    await result.promise;
    assert.equal(result.downloads[0].name, "Investigation - range.json");
    const exported = JSON.parse(await result.blob.text());
    assert.equal(exported.current_node, "end");
    assert.deepEqual(exported.metadata, conversation.metadata);
    assert.deepEqual(exported.mapping, {
        start: { ...conversation.mapping.start, parent: null, children: ["tool"] },
        tool: conversation.mapping.tool,
        hidden: conversation.mapping.hidden,
        end: { ...conversation.mapping.end, children: [] }
    });
});

test("JSON accepts the same message for both endpoints", async () => {
    const result = run({ conversation: branchedConversation(), source: rangeSource("json", "hidden-id", "hidden-id") });
    await result.promise;
    const exported = JSON.parse(await result.blob.text());
    assert.deepEqual(Object.keys(exported.mapping), ["hidden"]);
    assert.equal(exported.current_node, "hidden");
    assert.equal(exported.mapping.hidden.parent, null);
    assert.deepEqual(exported.mapping.hidden.children, []);
});

test("range export rejects missing, off-branch, and reversed endpoints before downloading", async () => {
    const cases = [
        ["start-id", undefined, /Specify both/],
        ["unknown-id", "end-id", /Start message ID is absent/],
        ["start-id", "alternate-id", /End message ID is absent/],
        ["end-id", "start-id", /start message must come before/]
    ];
    for (const [from, to, error] of cases) {
        const result = run({ conversation: branchedConversation(), source: rangeSource("json", from, to) });
        await assert.rejects(result.promise, error);
        assert.equal(result.downloads.length, 0);
    }
});

function runPicker(conversation = branchedConversation()) {
    class Element extends EventTarget {
        style = {};
        children = [];
        selectedIndex = 0;

        constructor(tag) { super(); this.tag = tag; }
        get value() { return this.tag === "select" ? this.children[this.selectedIndex]?.value ?? "" : this.inputValue; }
        set value(value) {
            if (this.tag === "select") this.selectedIndex = this.children.findIndex(option => option.value === value);
            else this.inputValue = value;
        }
        append(...children) { this.children.push(...children); }
        replaceChildren(...children) { this.children = children; }
        setAttribute() {}
        showModal() {}
        setCustomValidity(message) { this.validationMessage = message; }
        reportValidity() {}
        close() { this.dispatchEvent(new Event("close")); }
        remove() { this.removed = true; }
    }
    let showDialog;
    const dialogReady = new Promise(resolve => { showDialog = resolve; });
    const result = run({
        conversation,
        source: bookmarkletSource("range"),
        pickerDocument: {
            getElementById() { return null; },
            createElement(tag) { return new Element(tag); },
            body: { append: showDialog, appendChild() {} }
        },
        alert: assert.fail
    });
    return { result, ready: Promise.race([dialogReady, result.promise]) };
}

test("the range bookmarklet lets users pick visible messages and a file format", async () => {
    const { result, ready } = runPicker();
    const dialog = await ready;
    const [, form] = dialog.children;
    const [first, last, format] = form.children.map(label => label.children[0]);
    assert.deepEqual(first.children.map(option => option.value), ["-1", "0", "1", "2", "3"]);
    assert.match(first.children[2].textContent, /User · First message/);
    first.value = "2";
    last.value = "1";
    first.dispatchEvent(new Event("change"));
    last.dispatchEvent(new Event("change"));
    form.dispatchEvent(new Event("submit"));
    assert.match(last.validationMessage, /same message.*or a later message/);
    assert.equal(result.downloads.length, 0);
    first.value = "1";
    last.value = "2";
    first.dispatchEvent(new Event("change"));
    last.dispatchEvent(new Event("change"));
    format.selectedIndex = 1;
    form.dispatchEvent(new Event("submit"));
    await result.promise;
    assert.equal(dialog.removed, true);
    assert.equal(result.downloads[0].name, "Investigation - range.json");
    assert.deepEqual(Object.keys(JSON.parse(await result.blob.text()).mapping), ["start", "tool", "hidden", "end"]);
});

test("long chats render one page per endpoint and preserve selections across page jumps", async () => {
    const length = 2000;
    const mapping = Object.fromEntries(Array.from({ length }, (_, index) => [String(index), {
        parent: index ? String(index - 1) : null,
        message: {
            id: `message-${index}`,
            author: { role: index % 2 ? "assistant" : "user" },
            content: { content_type: "text", parts: [`Message ${index + 1}`] }
        }
    }]));
    const { result, ready } = runPicker({ title: "Long chat", mapping, current_node: String(length - 1) });
    const [, form] = (await ready).children;
    const [firstLabel, firstPager, lastLabel, lastPager, formatLabel] = form.children;
    const [first] = firstLabel.children;
    const [last] = lastLabel.children;
    const [, firstPageLabel, next] = firstPager.children;
    const [previous] = lastPager.children;
    const [firstPage] = firstPageLabel.children;
    assert.equal(first.children.length, 13);
    assert.equal(last.children.at(-1).value, "1999");

    firstPage.value = "166";
    firstPage.dispatchEvent(new Event("change"));
    assert.equal(first.children[1].value, "1980");
    first.value = "1981";
    first.dispatchEvent(new Event("change"));
    next.dispatchEvent(new Event("click"));
    assert.equal(first.children[1].value, "1981");
    assert.match(first.children[1].textContent, /Selected.*1982\. Assistant/);
    assert.equal(first.value, "1981");
    assert.ok(first.children.length <= 14);

    previous.dispatchEvent(new Event("click"));
    assert.equal(last.children[1].value, "1980");
    last.value = "1982";
    last.dispatchEvent(new Event("change"));
    formatLabel.children[0].value = "json";
    form.dispatchEvent(new Event("submit"));
    await result.promise;
    const exported = JSON.parse(await result.blob.text());
    assert.deepEqual(Object.keys(exported.mapping), ["1981", "1982"]);
});

test("cancelling the range picker closes it without a download", async () => {
    const { result, ready } = runPicker();
    const dialog = await ready;
    const [, form] = dialog.children;
    const [cancel] = form.children.at(-1).children;
    cancel.dispatchEvent(new Event("click"));
    await result.promise;
    assert.equal(dialog.removed, true);
    assert.equal(result.downloads.length, 0);
});
