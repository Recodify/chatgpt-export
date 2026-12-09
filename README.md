# ChatGPT Conversation Exporter

Export one ChatGPT conversation branch as a Markdown file using a browser bookmark or the developer console. Both methods run the same exporter source. There are no runtime dependencies or account settings.

## Usage

1. Sign in at [chatgpt.com](https://chatgpt.com) and open the conversation you want to export. Its URL should contain `/c/<conversation-id>`.
2. Choose one method:
   - **Bookmarklet:** Download and open [bookmarklet.html](bookmarklet.html), then drag its **Export ChatGPT conversation** link to your bookmarks bar. Click that bookmark while viewing the conversation.
   - **Console:** Open [export.js](export.js), copy the entire file, and paste it into the browser developer tools Console on the conversation page. Press Enter.
3. Your browser downloads a Markdown file named after the conversation.

The bookmarklet is generated directly from `export.js`; it contains the same code. When changing the exporter, run `npm run build:bookmarklet` and commit the updated HTML. The drag-to-bookmarks page is intended for current Safari, Chrome, Edge, and Firefox. If dragging is unavailable, create a bookmark and paste the link address from that page into its URL field.

Some browsers warn when pasting into the developer console. Read the script before allowing a paste. Run it only on a conversation you are authorized to access.

## What is exported

The file contains the title and the user and assistant text from the currently selected branch, in chronological order. Edited prompts and regenerated answers create alternative branches; this script follows the branch selected by ChatGPT's `current_node`. It omits system messages, tool messages, hidden messages, and assistant messages directed to tools. Images and other non-text parts appear as attachment placeholders.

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

The script calls ChatGPT's session and conversation endpoints using your existing signed-in browser session. It does not send data to a third-party service. The resulting Markdown file can contain private information; review it before sharing or committing it to a repository.

The endpoints and response format are undocumented and may change. The exporter currently expects a conversation URL at `chatgpt.com` containing a UUID after `/c/`. It exports text, not the full ChatGPT interface; citations, complex content, and attachments may not reproduce faithfully. If ChatGPT changes its API, the script may need an update.

## Development

Node.js is needed only to run the tests:

```sh
npm test
```

The test suite uses Node's built-in test runner and mocked browser APIs. The exporter itself runs in the browser and has no package dependencies.

## License

[MIT](LICENSE). This is an unofficial project and is not affiliated with or endorsed by OpenAI.
