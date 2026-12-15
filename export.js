// Paste this entire script into the console on an open ChatGPT conversation.
(async (format = "markdown") => {
    if (!["markdown", "json"].includes(format)) {
        throw new Error("Export format must be markdown or json.");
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
    if (format === "markdown" && (!conversation?.mapping || typeof conversation.mapping !== "object" ||
        !conversation.current_node || !conversation.mapping[conversation.current_node])) {
        throw new Error("Unexpected conversation data. ChatGPT may have changed its API.");
    }

    const title = typeof conversation.title === "string"
        ? conversation.title.replace(/\s+/g, " ").trim() || id
        : id;
    let output;
    if (format === "json") {
        output = JSON.stringify(conversation, null, 2);
    } else {
        const messages = [];
        const visited = new Set();
        let node = conversation.current_node;
        while (node) {
            if (visited.has(node) || !conversation.mapping[node]) {
                throw new Error("Incomplete or cyclic conversation data.");
            }
            visited.add(node);
            const entry = conversation.mapping[node];
            if (entry.message) messages.push(entry.message);
            node = entry.parent;
        }
        messages.reverse();

        const markdown = messages
            .filter(message =>
                ["user", "assistant"].includes(message.author?.role) &&
                (!message.recipient || message.recipient === "all") &&
                !message.metadata?.is_visually_hidden_from_conversation &&
                ["text", "multimodal_text"].includes(message.content?.content_type)
            )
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
        .replace(/[. ]+$/g, "").slice(0, 120) || id) + (format === "json" ? ".json" : ".md");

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
})();
