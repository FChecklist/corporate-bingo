// The public "What's new" page of this game, served at /changes: built from pages/changes.json (plain words for customers; the internal release list is not published).
// pages/changes.json is newest first; its first entry is the version in the footer.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function changesHtml(game, list) {
  const items = list.map((r) => `<h2>Version ${esc(r.version)}, released ${esc(r.date)}</h2><ul>${r.changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>What's new | ${esc(game)}</title>
<style>body{margin:0;padding:16px;max-width:720px;margin-inline:auto;font:16px/1.55 Inter,system-ui,sans-serif;color:#1d2a3a;background:#fff}h1,h2{color:#0B3D91}h2{font-size:17px;margin-top:24px}a{color:#0B3D91;display:inline-block;min-height:44px;line-height:44px}</style></head>
<body><main><div lang="hi" translate="no" style="text-align:center;font-weight:700">१३९</div><p><a href="/">${esc(game)}</a></p><h1>What&#8217;s new</h1>
${items}
</main></body></html>
`;
}

export function writeChanges(out, game, pagesDir) {
  writeFileSync(join(out, "changes.html"), changesHtml(game, JSON.parse(readFileSync(join(pagesDir, "changes.json"), "utf8"))));
}
