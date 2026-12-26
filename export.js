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
    let branch;
    if (format === "markdown" || pickRange || range) {
        branch = selectedBranch(conversation ?? {});
    }
    if (pickRange) {
        const selection = await chooseRange(branch);
        if (!selection) return;
        ({ format, range } = selection);
    }
    if (range) {
        const from = branch.findIndex(([, entry]) => entry.message?.id === range.from);
        const to = branch.findIndex(([, entry]) => entry.message?.id === range.to);
        if (from < 0) throw new Error(`Start message ID is absent from the selected branch: ${range.from}`);
        if (to < 0) throw new Error(`End message ID is absent from the selected branch: ${range.to}`);
        if (from > to) throw new Error("The start message must come before or match the end message.");
        branch = branch.slice(from, to + 1);
    }

    const title = typeof conversation.title === "string"
        ? conversation.title.replace(/\s+/g, " ").trim() || id
        : id;
    let output;
    if (format === "json") {
        const exported = range ? {
            ...conversation,
            current_node: branch.at(-1)[0],
            mapping: Object.fromEntries(branch.map(([key, entry], index) => [key, {
                ...entry,
                parent: index === 0 ? null : branch[index - 1][0],
                children: index === branch.length - 1 ? [] : [branch[index + 1][0]]
            }]))
        } : conversation;
        output = JSON.stringify(exported, null, 2);
    } else {
        const markdown = branch
            .map(([, entry]) => entry.message)
            .filter(message => isVisible(message) && ["text", "multimodal_text"].includes(message.content?.content_type))
            .map(message => {
                const role = message.author.role === "user" ? "User" : "Assistant";
                const body = (message.content.parts || [])
                    .map(part => typeof part === "string"
                        ? part
                        : `[Attachment: ${part?.content_type || "unknown"}]`)
                    .join("\n");
                return `## ${role}\n\n${body}`;
            })
            .join("\n\n---\n\n");
        const heading = title.replace(/([\\`*_{}\[\]<>()#+.!|])/g, "\\$1");
        output = `# ${heading}\n\n${markdown}${markdown ? "\n" : ""}`;
    }
    const filename = (title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
        .replace(/[. ]+$/g, "").slice(0, 120) || id) + (range ? " - range" : "") + (format === "json" ? ".json" : ".md");

    const url = URL.createObjectURL(new Blob([output], {
        type: format === "json" ? "application/json" : "text/markdown;charset=utf-8"
    }));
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
    console.log(`Exported: ${title}`);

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

    function isVisible(message) {
        return ["user", "assistant"].includes(message?.author?.role) &&
            (!message.recipient || message.recipient === "all") &&
            !message.metadata?.is_visually_hidden_from_conversation;
    }

    function chooseRange(branch) {
        const messages = branch.map(([, entry]) => entry.message)
            .filter(message => isVisible(message) && typeof message.id === "string" && message.id.trim());
        if (!messages.length) throw new Error("The selected branch has no messages to pick from.");
        const dialogId = "chatgpt-export-range-dialog";
        if (document.getElementById(dialogId)) return;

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
        const pageSize = 12;
        const pageCount = Math.ceil(messages.length / pageSize);
        const first = addEndpoint("First message", 1);
        const last = addEndpoint("Last message", pageCount);
        const fileFormat = addSelect("Format", [["markdown", "Markdown"], ["json", "JSON"]]);
        fileFormat.required = true;
        const actions = document.createElement("div");
        Object.assign(actions.style, { display: "flex", justifyContent: "flex-end", gap: "0.75rem" });
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancel";
        const submit = document.createElement("button");
        submit.type = "submit";
        submit.textContent = "Download";
        Object.assign(cancel.style, controlStyle);
        Object.assign(submit.style, controlStyle);
        actions.append(cancel, submit);
        form.append(actions);

        let selection;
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
            selection = { format: fileFormat.value, range: { from: messages[from].id, to: messages[to].id } };
            dialog.close();
        });
        cancel.addEventListener("click", () => dialog.close());

        return new Promise(resolve => {
            dialog.addEventListener("close", () => {
                dialog.remove();
                resolve(selection);
            }, { once: true });
            document.body.append(dialog);
            dialog.showModal();
        });

        function addEndpoint(labelText, initialPage) {
            const select = addSelect(labelText, []);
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
            const preview = text?.slice(0, 180).replace(/\s+/g, " ").trim() || "[No text preview]";
            const summary = preview.length > 90 || text?.length > 180 ? `${preview.slice(0, 90)}…` : preview;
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

        function addSelect(labelText, choices) {
            const label = document.createElement("label");
            label.textContent = labelText;
            const select = document.createElement("select");
            Object.assign(select.style, controlStyle, { appearance: "auto", display: "block", width: "100%" });
            select.append(...choices.map(([value, text]) => option(value, text)));
            label.append(select);
            form.append(label);
            return select;
        }
    }
})();
