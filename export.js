// Paste this entire script into the console on an open ChatGPT conversation.
(async (format = "markdown", range) => {
    const pickRange = format === "range";
    if (!["markdown", "json", "range"].includes(format)) {
        throw new Error("Export format must be markdown or json, or range to open the picker.");
    }
    if (range !== undefined && [range?.from, range?.to].some(id => typeof id !== "string" || !id.trim())) {
        throw new Error("Specify both from and to message IDs for a range export.");
    }
    const match = location.pathname.match(/(?:^|\/)c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i);
    if (location.hostname !== "chatgpt.com" || !match) {
        throw new Error("Open a conversation at chatgpt.com/c/... before running this script.");
    }
    const id = match[1];
    const picker = pickRange ? openRangeDialog() : undefined;
    if (pickRange && !picker) return;

    try {
        await runExport();
    } catch (error) {
        if (!picker || picker.dialog.open) throw error;
    } finally {
        picker?.dialog.remove();
    }

    async function runExport() {
        const sessionResponse = await fetch("/api/auth/session");
        if (!sessionResponse.ok) {
            throw new Error(`Could not read the ChatGPT session (HTTP ${sessionResponse.status}).`);
        }
        const session = await sessionResponse.json();
        if (!session?.accessToken) {
            throw new Error("No authenticated ChatGPT session found. Sign in and try again.");
        }

        const response = await fetch(`/backend-api/conversation/${id}`, {
            headers: { Authorization: `Bearer ${session.accessToken}` }
        });
        if (!response.ok) {
            throw new Error(`Could not load the conversation (HTTP ${response.status}).`);
        }
        const conversation = await response.json();
        const branch = format !== "json" || range ? selectedBranch(conversation ?? {}) : undefined;
        const title = typeof conversation.title === "string"
            ? conversation.title.replace(/\s+/g, " ").trim() || id
            : id;
        const basename = title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
            .replace(/[. ]+$/g, "").slice(0, 120) || id;

        if (pickRange) {
            if (picker.dialog.open) await chooseRange(branch, picker, exportConversation);
        } else {
            exportConversation(format, range);
        }

        function exportConversation(fileFormat, endpoints) {
            let entries = branch;
            if (endpoints) {
                const from = branch.findIndex(([, entry]) => entry.message?.id === endpoints.from);
                const to = branch.findIndex(([, entry]) => entry.message?.id === endpoints.to);
                if (from < 0) throw new Error(`Start message ID is absent from the selected branch: ${endpoints.from}`);
                if (to < 0) throw new Error(`End message ID is absent from the selected branch: ${endpoints.to}`);
                if (from > to) throw new Error("The start message must come before or match the end message.");
                entries = branch.slice(from, to + 1);
            }
            const filename = basename + (endpoints ? " - range" : "");
            if (fileFormat === "markdown") {
                const markdown = entries
                    .map(([, entry]) => entry.message)
                    .filter(isTranscriptMessage)
                    .map(message => {
                        const role = message.author.role === "user" ? "User" : "Assistant";
                        const body = (message.content.parts || [])
                            .map(part => typeof part === "string" ? part : attachmentLabel(part))
                            .join("\n");
                        return `## ${role}\n\n${body}`;
                    })
                    .join("\n\n---\n\n");
                const heading = title.replace(/([\\`*_{}\[\]<>()#+.!|])/g, "\\$1");
                download(`${filename}.md`, `# ${heading}\n\n${markdown}${markdown ? "\n" : ""}`, "text/markdown;charset=utf-8");
            } else {
                const exported = endpoints ? {
                    ...conversation,
                    current_node: entries.at(-1)[0],
                    mapping: Object.fromEntries(entries.map(([key, entry], index) => [key, {
                        ...entry,
                        parent: index === 0 ? null : entries[index - 1][0],
                        children: index === entries.length - 1 ? [] : [entries[index + 1][0]]
                    }]))
                } : conversation;
                download(`${filename}.json`, JSON.stringify(exported, null, 2), "application/json");
            }
            console.log(`Exported: ${title}`);
        }
    }

    function download(filename, output, type) {
        const url = URL.createObjectURL(new Blob([output], { type }));
        try {
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            try {
                link.click();
            } finally {
                link.remove();
            }
        } finally {
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    }

    function selectedBranch({ mapping, current_node: current }) {
        if (!mapping || typeof mapping !== "object" || !current || !Object.hasOwn(mapping, current) || !mapping[current]) {
            throw new Error("Unexpected conversation data. ChatGPT may have changed its API.");
        }
        const branch = [];
        const visited = new Set();
        for (let node = current; node; node = mapping[node].parent) {
            if (visited.has(node) || !Object.hasOwn(mapping, node) || !mapping[node]) {
                throw new Error("Incomplete or cyclic conversation data.");
            }
            visited.add(node);
            branch.push([node, mapping[node]]);
        }
        return branch.reverse();
    }

    function isTranscriptMessage(message) {
        return ["user", "assistant"].includes(message?.author?.role) &&
            (!message.recipient || message.recipient === "all") &&
            !message.metadata?.is_visually_hidden_from_conversation &&
            ["text", "multimodal_text"].includes(message.content?.content_type);
    }

    function attachmentLabel(part) {
        return `[Attachment: ${part?.content_type || "unknown"}]`;
    }

    function nearbyMessages() {
        const { clientWidth: width, clientHeight: height } = document.documentElement;
        const messageSelector = "[data-message-id]";
        const ids = new Set();
        const snippets = new Set();
        const seenTurns = new Set();
        let scrollAnchor;
        // Hit-test near the viewport center without measuring every message in the DOM.
        for (const row of [0.5, 0.35, 0.65, 0.2, 0.8]) {
            for (const column of [0.6, 0.45, 0.75, 0.3, 0.88]) {
                for (const element of document.elementsFromPoint(width * column, height * row)) {
                    const message = element.closest(messageSelector);
                    if (message) ids.add(message.getAttribute("data-message-id"));
                    const turn = element.closest('[data-testid^="conversation-turn-"], [data-turn-id]');
                    if (turn || message || element.closest("main, [role=main]")) {
                        const block = element.closest("p, li, pre, td, blockquote, h1, h2, h3, h4") ?? message;
                        if (block && snippets.size < 8) {
                            const text = normalizeText((block.textContent ?? "").trim().slice(0, 120));
                            if (text.length >= 18) snippets.add(text);
                        }
                        scrollAnchor ??= element;
                    }
                    if (!turn || seenTurns.has(turn)) continue;
                    seenTurns.add(turn);
                    ids.add(turn.getAttribute("data-turn-id"));
                    for (const candidate of turn.querySelectorAll(messageSelector)) {
                        ids.add(candidate.getAttribute("data-message-id"));
                    }
                }
            }
        }
        const scrollFraction = getScrollFraction(scrollAnchor) ?? getScrollFraction(document.scrollingElement);
        return { ids, snippets, scrollFraction };
    }

    function getScrollFraction(element) {
        for (let current = element; current; current = current.parentElement) {
            const max = current.scrollHeight - current.clientHeight;
            if (current.scrollTop > 0 && max > 0 && current.clientHeight >= document.documentElement.clientHeight / 2) {
                return Math.min(1, current.scrollTop / max);
            }
        }
    }

    function normalizeText(text) {
        return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    }

    function nearbyMessageIndex(messages, { ids, snippets, scrollFraction }) {
        for (const id of ids) {
            const index = messages.findIndex(message => message.id === id);
            if (index >= 0) return index;
        }
        if (snippets.size) {
            const texts = messages.map(message => {
                const parts = message.content?.parts;
                return Array.isArray(parts) ? normalizeText(parts.filter(part => typeof part === "string").join(" ")) : "";
            });
            for (const snippet of snippets) {
                const first = texts.findIndex(text => text.includes(snippet));
                if (first >= 0 && first === texts.findLastIndex(text => text.includes(snippet))) return first;
            }
        }
        return scrollFraction === undefined ? -1 : Math.round(scrollFraction * (messages.length - 1));
    }

    function openRangeDialog() {
        const dialogId = "chatgpt-export-range-dialog";
        if (document.getElementById(dialogId)) return;
        const nearby = nearbyMessages();

        const dialog = document.createElement("dialog");
        dialog.id = dialogId;
        dialog.setAttribute("aria-labelledby", `${dialogId}-title`);
        Object.assign(dialog.style, {
            width: "min(36rem, calc(100% - 2rem))",
            margin: "auto",
            padding: "1rem",
            colorScheme: "light dark",
            color: "CanvasText",
            background: "Canvas",
            border: "1px solid CanvasText",
            borderRadius: "0.5rem"
        });
        const heading = document.createElement("h2");
        heading.id = `${dialogId}-title`;
        heading.textContent = "Export ChatGPT Range";
        Object.assign(heading.style, { fontWeight: "bold", marginBottom: "0.75rem" });
        const form = document.createElement("form");
        form.method = "dialog";
        Object.assign(form.style, { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "0.75rem" });
        dialog.append(heading, form);

        const controlStyle = {
            background: "ButtonFace", color: "ButtonText", border: "1px solid GrayText",
            borderRadius: "0.25rem", padding: "0.375rem 0.5rem"
        };
        const close = document.createElement("button");
        close.type = "button";
        close.textContent = "Close";
        Object.assign(close.style, controlStyle, { justifySelf: "end" });
        close.addEventListener("click", () => dialog.close());
        const loading = document.createElement("p");
        loading.setAttribute("role", "status");
        loading.textContent = "Loading conversation…";
        form.append(loading, close);
        dialog.addEventListener("close", () => dialog.remove(), { once: true });
        document.body.append(dialog);
        dialog.showModal();
        return { dialog, form, close, controlStyle, nearby };
    }

    function chooseRange(branch, { dialog, form, close, controlStyle, nearby }, exportRange) {
        const messages = branch.map(([, entry]) => entry.message)
            .filter(message => isTranscriptMessage(message) && typeof message.id === "string" && message.id.trim());
        if (!messages.length) throw new Error("The selected branch has no messages to pick from.");
        form.replaceChildren();
        const pageSize = 12;
        const pageCount = Math.ceil(messages.length / pageSize);
        const index = nearbyMessageIndex(messages, nearby);
        const nearbyPage = index >= 0 ? Math.floor(index / pageSize) + 1 : undefined;
        const first = addEndpoint("First message", nearbyPage ?? 1);
        const last = addEndpoint("Last message", nearbyPage ?? pageCount);
        const actions = document.createElement("div");
        Object.assign(actions.style, { display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: "0.75rem" });
        actions.append(downloadButton("Markdown", "markdown"), downloadButton("JSON", "json"), close);
        form.append(actions);

        const clearError = () => {
            first.select.setCustomValidity("");
            last.select.setCustomValidity("");
        };
        first.select.addEventListener("change", clearError);
        last.select.addEventListener("change", clearError);
        form.addEventListener("submit", event => {
            event.preventDefault();
            const from = first.index;
            const to = last.index;
            if (from < 0) return showError(first.select, "Choose the first message.");
            if (to < 0) return showError(last.select, "Choose the last message.");
            if (from > to) {
                showError(last.select, "Choose the same message as the start or a later message.");
                return;
            }
            try {
                exportRange(event.submitter?.value ?? "markdown", { from: messages[from].id, to: messages[to].id });
            } catch (error) {
                alert(error.message);
            }
        });
        return new Promise(resolve => {
            dialog.addEventListener("close", () => resolve(), { once: true });
        });

        function downloadButton(label, fileFormat) {
            const button = document.createElement("button");
            button.type = "submit";
            button.value = fileFormat;
            button.textContent = `Download ${label}`;
            Object.assign(button.style, controlStyle);
            return button;
        }

        function addEndpoint(labelText, initialPage) {
            const label = document.createElement("label");
            label.textContent = labelText;
            const select = document.createElement("select");
            Object.assign(select.style, controlStyle, { appearance: "auto", display: "block", width: "100%" });
            label.append(select);
            form.append(label);
            let page = initialPage;
            let index = -1;
            select.addEventListener("change", () => { index = Number(select.value); });

            const pager = document.createElement("div");
            Object.assign(pager.style, { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" });
            const previous = pageButton("Previous", -1);
            const next = pageButton("Next", 1);
            const pageLabel = document.createElement("label");
            pageLabel.textContent = "Page ";
            const pageInput = document.createElement("input");
            pageInput.inputMode = "numeric";
            pageInput.setAttribute("aria-label", `${labelText} page`);
            Object.assign(pageInput.style, controlStyle, { width: "4rem" });
            const pageTotal = document.createElement("span");
            pageTotal.textContent = ` of ${pageCount}`;
            pageLabel.append(pageInput, pageTotal);
            pager.append(previous, pageLabel, next);
            if (pageCount > 1) form.append(pager);
            renderPage();
            pageInput.addEventListener("change", jumpToPage);
            pageInput.addEventListener("keydown", event => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                jumpToPage();
            });
            return { select, get index() { return index; } };

            function pageButton(text, step) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = text;
                button.setAttribute("aria-label", `${text} page for ${labelText.toLowerCase()}`);
                Object.assign(button.style, controlStyle);
                button.addEventListener("click", () => {
                    page += step;
                    renderPage();
                });
                return button;
            }

            function jumpToPage() {
                const target = Number(pageInput.value);
                if (pageInput.value.trim() && Number.isInteger(target)) {
                    page = Math.max(1, Math.min(pageCount, target));
                }
                renderPage();
            }

            function renderPage() {
                const start = (page - 1) * pageSize;
                const end = Math.min(start + pageSize, messages.length);
                const placeholder = option("-1", "Select a message");
                placeholder.disabled = true;
                const choices = [placeholder];
                if (index >= 0 && (index < start || index >= end)) {
                    choices.push(option(String(index), `Selected · ${messageLabel(index)}`));
                }
                for (let position = start; position < end; position++) {
                    choices.push(option(String(position), messageLabel(position)));
                }
                select.replaceChildren(...choices);
                select.value = String(index);
                pageInput.value = String(page);
                previous.disabled = page === 1;
                next.disabled = page === pageCount;
            }
        }

        function messageLabel(index) {
            const message = messages[index];
            const role = message.author.role === "user" ? "User" : "Assistant";
            const parts = message.content?.parts;
            const text = Array.isArray(parts) ? parts.find(part => typeof part === "string" && part.length) : "";
            const preview = text?.slice(0, 180).replace(/\s+/g, " ").trim();
            let summary = preview;
            if (preview) {
                if (preview.length > 90 || text.length > 180) summary = `${preview.slice(0, 90)}…`;
            } else {
                const attachment = Array.isArray(parts) && parts.find(part => part && typeof part === "object");
                summary = attachment ? attachmentLabel(attachment) : "[Empty message]";
            }
            return `${index + 1}. ${role} · ${summary}`;
        }
        function showError(select, message) {
            select.setCustomValidity(message);
            select.reportValidity();
        }

        function option(value, text) {
            const node = document.createElement("option");
            node.value = value;
            node.textContent = text;
            return node;
        }

    }
})();
