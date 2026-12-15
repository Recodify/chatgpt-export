# ChatGPT Conversation Exporter

Export a ChatGPT conversation as readable Markdown or as the complete JSON response, using a browser bookmark or the developer console. Both methods run the same exporter source. There are no runtime dependencies or account settings.

## Usage

1. Sign in at [chatgpt.com](https://chatgpt.com) and open the conversation you want to export. Its URL should contain `/c/<conversation-id>`.
2. Choose one method:
   - **Bookmarklet:** Open [bookmarklet.html](bookmarklet.html), then drag **Export ChatGPT Markdown** and/or **Export ChatGPT JSON** to your bookmarks bar. Click the desired bookmark while viewing the conversation.
   - **Console:** Open [export.js](export.js), copy the entire file, and paste it into the browser developer tools Console on the conversation page. Press Enter for Markdown. For JSON, change the final `})();` to `})("json");` before running it.
3. Your browser downloads a `.md` or `.json` file named after the conversation.


Some browsers warn when pasting into the developer console. Read the script before allowing a paste. Run it only on a conversation you are authorized to access.

## What is exported

**Markdown** contains the title and the user and assistant text from the currently selected branch, in chronological order. Edited prompts and regenerated answers create alternative branches; Markdown follows the branch selected by ChatGPT's `current_node`. It omits system messages, tool messages, hidden messages, and assistant messages directed to tools. Images and other non-text parts appear as attachment placeholders.

**JSON** contains the complete conversation object returned by ChatGPT's conversation endpoint, including alternative branches, tool and hidden messages, and metadata present in that response.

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
