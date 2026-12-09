const fs = require("node:fs");

const source = fs.readFileSync("export.js", "utf8").trim();
const url = "javascript:" + encodeURIComponent(source);
const escape = value => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
fs.writeFileSync("bookmarklet.html", `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>ChatGPT Export bookmarklet</title>
<h1>ChatGPT Export bookmarklet</h1>
<p>Drag this link to your bookmarks bar:</p>
<p><a href="${escape(url)}">Export ChatGPT conversation</a></p>
<p>Open a conversation at chatgpt.com, then click the bookmark.</p>
</html>\n`);
