const fs = require("node:fs");

const source = fs.readFileSync("export.js", "utf8").trim();
if (!source.endsWith("})();")) throw new Error("Unexpected exporter entry point");
const bookmarklet = format => "javascript:" + encodeURIComponent(
    source.slice(0, -5) + `})("${format}");`
);
const escape = value => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
fs.writeFileSync("bookmarklet.html", `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>ChatGPT Export bookmarklet</title>
<h1>ChatGPT Export bookmarklet</h1>
<p>Drag either link to your bookmarks bar:</p>
<p><a href="${escape(bookmarklet("markdown"))}">Export ChatGPT Markdown</a></p>
<p><a href="${escape(bookmarklet("json"))}">Export ChatGPT JSON</a></p>
<p>Open a conversation at chatgpt.com, then click the bookmark.</p>
</html>\n`);
