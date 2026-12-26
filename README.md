# ChatGPT Conversation Exporter

Export a full ChatGPT conversation or a range of messages as Markdown or JSON using a browser bookmark or the developer console. Both methods run the same exporter source. There are no runtime dependencies or account settings.

## Usage

1. Sign in at [chatgpt.com](https://chatgpt.com) and open the conversation you want to export. Its URL should contain `/c/<conversation-id>`.
2. Choose one method:
   - **Bookmarklet:** Open [bookmarklet.html](bookmarklet.html), then drag **Export ChatGPT Markdown** and/or **Export ChatGPT JSON** to your bookmarks bar. Click the desired bookmark while viewing the conversation.
   - **Console:** Open [export.js](export.js), copy the entire file, and paste it into the browser developer tools Console on the conversation page. Press Enter for Markdown. For JSON, change the final `})();` to `})("json");` before running it.
3. Your browser downloads a `.md` or `.json` file named after the conversation.


Some browsers warn when pasting into the developer console. Read the script before allowing a paste. Run it only on a conversation you are authorized to access.

## Export a message range

Drag **Export ChatGPT Range** from [bookmarklet.html](bookmarklet.html) to your bookmarks bar. Open the conversation
and click the bookmark. The dialog opens with a loading indicator while it fetches the conversation. Both pickers
start near your scroll position using a visible message or an estimate from the scroll position. You can use your
browser's Find feature to scroll to a message before opening the picker.

Choose the first and last messages by their previews. Use **Download Markdown** and **Download JSON** to save either
or both files, then click **Close**. The picker keeps the range selected between downloads. Long chats show 12 messages
per page in each picker. Use **Previous**, **Next**, or enter a page number to browse without losing your selections.
Select the same message twice for a single-message range.

The picker shows transcript messages and attachment previews. Reasoning entries remain available in JSON when they
fall inside the selected range.

To use message IDs directly, replace the final `})();` in [export.js](export.js) before pasting it into the console.
Use the values of `message.id` from the conversation JSON for `from` and `to`.

```js
})("json", { from: "first-message-id", to: "last-message-id" });
```

Use `"markdown"` for Markdown. Both endpoints must be on the selected branch and are included. Range filenames end
in ` - range.md` or ` - range.json`.

## What is exported

**Markdown** contains the title and the user and assistant text from the currently selected branch, in chronological order. Edited prompts and regenerated answers create alternative branches; Markdown follows the branch selected by ChatGPT's `current_node`. It omits system messages, tool messages, hidden messages, and assistant messages directed to tools. Images and other non-text parts appear as attachment placeholders.

**JSON** contains the complete conversation object returned by ChatGPT's conversation endpoint, including alternative branches, tool and hidden messages, and metadata present in that response. A JSON range keeps the selected slice of the message graph, including its hidden and tool messages. The exported `current_node` points to the last retained node. Conversation and message metadata are preserved and may still refer to messages or information outside the range.

Example:

```markdown
# Weekend plans

## User

Any ideas for Saturday?

---

## Assistant

Try a walk and a museum.
```

## Privacy and compatibility

The script calls ChatGPT's session and conversation endpoints using your existing signed-in browser session. It does not send data to a third-party service. Exports can contain private information; JSON can include messages and metadata absent from Markdown. Review either file before sharing or committing it to a repository.

The endpoints and response format are undocumented and may change. The exporter currently expects a conversation URL at `chatgpt.com` containing a UUID after `/c/`. Markdown exports text, not the full ChatGPT interface; citations, complex content, and attachments may not reproduce faithfully. JSON contains the API response, which may also omit content visible in the interface. If ChatGPT changes its API, the script may need an update.

## Development


`npm test` - run tests
`npm run build:bookmarklet` - rebuild bookmarklet html.


## License

[MIT](LICENSE). This is an unofficial project and is not affiliated with or endorsed by OpenAI.
