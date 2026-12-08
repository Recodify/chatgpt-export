(async () => {
    const id = "6aee1996-065c-83ed-b9d4-000fc1d5ad7d";

    // Obtain the current session token
    const session = await fetch("/api/auth/session")
        .then(r => r.json());

    if (!session.accessToken)
        throw new Error("No authenticated session");

    // Retrieve the conversation
    const response = await fetch(
        `/backend-api/conversation/${id}`,
        {
            headers: {
                Authorization: `Bearer ${session.accessToken}`
            }
        }
    );

    if (!response.ok)
        throw new Error(`HTTP ${response.status}`);

    const conversation = await response.json();
    const messages = [];

    // Traverse the active branch
    let node = conversation.current_node;

    while (node) {
        const entry = conversation.mapping[node];
        if (!entry) break;
        if (entry.message) messages.push(entry.message);
        node = entry.parent;
    }

    messages.reverse();

    // Convert visible messages to Markdown
    const markdown = messages
        .filter(m =>
            ["user", "assistant"].includes(m.author?.role) &&
            (!m.recipient || m.recipient === "all") &&
            !m.metadata?.is_visually_hidden_from_conversation &&
            ["text", "multimodal_text"].includes(
                m.content?.content_type
            )
        )
        .map(m => {
            const role = m.author.role === "user"
                ? "User"
                : "Assistant";

            const text = (m.content?.parts || [])
                .map(p => typeof p === "string"
                    ? p
                    : `[Attachment: ${p.content_type || "unknown"}]`
                )
                .join("\n");

            return `## ${role}\n\n${text}`;
        })
        .join("\n\n---\n\n");

    const title = conversation.title || id;
    const output = `# ${title}\n\n${markdown}\n`;

    // Download the Markdown file
    const blob = new Blob([output], {
        type: "text/markdown;charset=utf-8"
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_") + ".md";

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    console.log(`Exported: ${title}`);
})();
