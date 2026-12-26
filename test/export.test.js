const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync("export.js", "utf8");
const id = "12345678-1234-1234-1234-123456789abc";

function run({ hostname = "chatgpt.com", pathname = "/c/" + id, token = "test-token", conversation, source = script,
    pickerDocument, alert, networkReady } = {}) {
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
            if (networkReady) await networkReady;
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

function runPicker(conversation = branchedConversation(), { nearbyId, nearbyText, scrollTop, networkReady } = {}) {
    let showDialog;
    let showPicker;
    const dialogOpen = new Promise(resolve => { showDialog = resolve; });
    const dialogReady = new Promise(resolve => { showPicker = resolve; });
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
        replaceChildren(...children) {
            this.children = children;
            if (this.tag === "form") showPicker();
        }
        setAttribute() {}
        showModal() { this.open = true; }
        setCustomValidity(message) { this.validationMessage = message; }
        reportValidity() {}
        close() { this.open = false; this.dispatchEvent(new Event("close")); }
        remove() { this.removed = true; }
    }
    const result = run({
        conversation,
        networkReady,
        source: bookmarkletSource("range"),
        pickerDocument: {
            documentElement: { clientWidth: 1000, clientHeight: 800 },
            scrollingElement: { scrollTop, clientHeight: 800, scrollHeight: 1800 },
            elementsFromPoint(x, y) {
                if ((!nearbyId && !nearbyText) || x !== 600 || y !== 400) return [];
                return [{
                    textContent: nearbyText,
                    closest(selector) {
                        if (selector === "[data-message-id]" && nearbyId) return this;
                        if (nearbyText && (selector.startsWith("main,") || selector.startsWith("p,"))) return this;
                        return null;
                    },
                    getAttribute() { return nearbyId; }
                }];
            },
            getElementById() { return null; },
            createElement(tag) { return new Element(tag); },
            body: { append: showDialog, appendChild() {} }
        },
        alert: assert.fail
    });
    return { result, opened: dialogOpen, ready: Promise.race([dialogReady.then(() => dialogOpen), result.promise]) };
}

function submitWith(form, button) {
    const event = new Event("submit", { cancelable: true });
    event.submitter = button;
    form.dispatchEvent(event);
}

test("the range bookmarklet downloads each format without closing or losing the range", async () => {
    const conversation = branchedConversation();
    conversation.mapping.tool.message.author.role = "assistant";
    conversation.mapping.tool.message.content = { content_type: "thoughts" };
    conversation.mapping.tail.message.content = { content_type: "multimodal_text", parts: [{ content_type: "image_asset_pointer" }] };
    const { result, ready } = runPicker(conversation);
    const dialog = await ready;
    const [, form] = dialog.children;
    const [first, last] = form.children.map(label => label.children[0]);
    const [markdown, json, close] = form.children.at(-1).children;
    assert.deepEqual(first.children.map(option => option.value), ["-1", "0", "1", "2", "3"]);
    assert.match(first.children[2].textContent, /User · First message/);
    assert.match(first.children.at(-1).textContent, /Attachment: image_asset_pointer/);
    first.value = "2";
    last.value = "1";
    first.dispatchEvent(new Event("change"));
    last.dispatchEvent(new Event("change"));
    submitWith(form, json);
    assert.match(last.validationMessage, /same message.*or a later message/);
    assert.equal(result.downloads.length, 0);
    first.value = "1";
    last.value = "2";
    first.dispatchEvent(new Event("change"));
    last.dispatchEvent(new Event("change"));
    submitWith(form, markdown);
    assert.equal(result.downloads[0].name, "Investigation - range.md");
    assert.match(await result.blob.text(), /First message[\s\S]*Last message/);
    assert.equal(dialog.removed, undefined);
    assert.equal(first.value, "1");
    assert.equal(last.value, "2");
    submitWith(form, json);
    assert.equal(result.downloads[1].name, "Investigation - range.json");
    assert.deepEqual(Object.keys(JSON.parse(await result.blob.text()).mapping), ["start", "tool", "hidden", "end"]);
    close.dispatchEvent(new Event("click"));
    await result.promise;
    assert.equal(dialog.removed, true);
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
    const { result, ready } = runPicker({ title: "Long chat", mapping, current_node: String(length - 1) }, { nearbyId: "message-100" });
    const [, form] = (await ready).children;
    const [firstLabel, firstPager, lastLabel, lastPager, actions] = form.children;
    const [first] = firstLabel.children;
    const [last] = lastLabel.children;
    const [, firstPageLabel, next] = firstPager.children;
    const [, lastPageLabel] = lastPager.children;
    const [firstPage] = firstPageLabel.children;
    const [lastPage] = lastPageLabel.children;
    assert.equal(first.children.length, 13);
    assert.equal(firstPage.value, "9");
    assert.equal(lastPage.value, "9");
    assert.equal(last.children[5].value, "100");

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

    lastPage.value = "166";
    lastPage.dispatchEvent(new Event("change"));
    assert.equal(last.children[1].value, "1980");
    last.value = "1982";
    last.dispatchEvent(new Event("change"));
    const [, json, close] = actions.children;
    submitWith(form, json);
    close.dispatchEvent(new Event("click"));
    await result.promise;
    const exported = JSON.parse(await result.blob.text());
    assert.deepEqual(Object.keys(exported.mapping), ["1981", "1982"]);
});

test("closing the range picker before selecting a range starts no download", async () => {
    const { result, ready } = runPicker();
    const dialog = await ready;
    const [, form] = dialog.children;
    const close = form.children.at(-1).children.at(-1);
    close.dispatchEvent(new Event("click"));
    await result.promise;
    assert.equal(dialog.removed, true);
    assert.equal(result.downloads.length, 0);
});

test("the loading dialog opens before fetch completes and falls back from an unknown ID to visible text", async () => {
    const mapping = Object.fromEntries(Array.from({ length: 36 }, (_, index) => [String(index), {
        parent: index ? String(index - 1) : null,
        message: {
            id: `message-${index}`,
            author: { role: "assistant" },
            content: { content_type: "text", parts: [`## Message ${index}.\n\nThis is the **visible paragraph number ${index}** in the conversation.`] }
        }
    }]));
    const conversation = { title: "Long chat", mapping, current_node: "35" };
    let finishRequest;
    const networkReady = new Promise(resolve => { finishRequest = resolve; });
    const { result, opened, ready } = runPicker(conversation, {
        nearbyId: "unmatched-id", nearbyText: "This is the visible paragraph number 25 in the conversation.",
        scrollTop: 250, networkReady
    });
    const dialog = await opened;
    const [, form] = dialog.children;
    assert.equal(dialog.open, true);
    assert.equal(form.children[0].textContent, "Loading conversation…");
    assert.equal(result.calls.length, 1);
    finishRequest();
    assert.equal(await ready, dialog);
    assert.equal(form.children[1].children[1].children[0].value, "3");
    assert.equal(form.children[3].children[1].children[0].value, "3");
    form.children.at(-1).children.at(-1).dispatchEvent(new Event("click"));
    await result.promise;

    const estimate = runPicker(conversation, { scrollTop: 500 });
    const [, estimateForm] = (await estimate.ready).children;
    assert.equal(estimateForm.children[1].children[1].children[0].value, "2");
    assert.equal(estimateForm.children[3].children[1].children[0].value, "2");
    estimateForm.children.at(-1).children.at(-1).dispatchEvent(new Event("click"));
    await estimate.result.promise;
});
