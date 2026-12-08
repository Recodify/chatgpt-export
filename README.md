# ChatGPT Conversation Exporter

A lightweight, dependency-free JavaScript utility for exporting individual ChatGPT conversations to Markdown directly from your browser.

Unlike ChatGPT's built-in data export, this script allows you to export a single conversation without downloading your entire account history or creating a publicly accessible share link.

## Features

- Export any conversation accessible to your authenticated ChatGPT account.
- Preserve original message content and Markdown formatting.
- Retrieve the entire active conversation branch.
- Preserve chronological message order.
- Clearly distinguish user and assistant messages.
- Exclude system messages, hidden context, internal reasoning and tool calls.
- Automatically name the downloaded file using the conversation title.
- No browser extensions, dependencies or third-party services.

## Usage

1. Log in to [chatgpt.com](https://chatgpt.com).
2. Navigate to the conversation you wish to export.
3. Copy the conversation ID from the URL.

   ```
   https://chatgpt.com/c/6aee1996-065c-83ed-b9d4-000fc1d5ad7d
   ```

4. Open the export script and update the `id` constant with your conversation ID.
5. Open your browser's developer tools (`F12`).
6. Select the **Console** tab.
7. Paste the script into the console and press Enter.

The conversation will automatically download as a `.md` file.

## Example output

```markdown
# Conversation Title

## User

Original user message.

---

## Assistant

Original assistant response.

---

## User

Follow-up message.
```

## How it works

The script uses the existing authenticated browser session to retrieve conversation data from ChatGPT's internal API.

ChatGPT stores conversations as a tree rather than a linear sequence of messages. This accommodates edited prompts, regenerated responses and alternative conversation branches.

The exporter traverses the tree backwards from the current node, following parent references. It then reverses the resulting sequence and converts visible user and assistant messages into Markdown.

This produces a transcript of the active conversation branch rather than a dump of the underlying conversation tree.

## Privacy and security

- The script runs entirely within your browser.
- Authentication credentials are not transmitted to third parties.
- No external libraries or services are used.
- Conversations are not made publicly accessible.
- The exported file is stored locally.

Always review JavaScript before executing it in an authenticated browser session.

## Limitations

- Only the active conversation branch is exported.
- Images and attachments are represented by placeholders rather than embedded content.
- Internal citation markers may require additional processing.
- Some specialised message types are excluded.
- The export preserves message text but does not reproduce the ChatGPT interface.
- The script relies on undocumented internal API endpoints and may stop working if OpenAI changes its implementation.

## Use cases

- Archiving individual conversations.
- Importing conversations into other LLMs.
- Independent conversation analysis.
- Research and reproducibility.
- Version-controlled conversation transcripts.
- Maintaining a local knowledge base.
- Sharing conversations without creating public links.

## Disclaimer

This is an unofficial utility and is not affiliated with or endorsed by OpenAI. Compatibility with future versions of ChatGPT is not guaranteed.
