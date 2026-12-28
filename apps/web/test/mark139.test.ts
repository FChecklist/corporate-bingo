import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

// Guard: every page carries the approved small mark "१३९" exactly once, with the approved look. See README / release 1.3.3.
const ROOT = join(import.meta.dir, "../../..");
const PUB = join(ROOT, "apps/web/public");
const MARK = '<div class="mark139 notranslate" lang="hi" translate="no" aria-hidden="true"><span>१३९</span></div>';
const RULE1 = '.mark139{position:absolute;top:0;left:0;right:0;margin:0;padding:1px 0 0;text-align:center;line-height:1;pointer-events:none;user-select:none;z-index:2147483647;font-family:"Noto Sans Devanagari","Mukta","Nirmala UI","Mangal","Kohinoor Devanagari","Devanagari Sangam MN",sans-serif;font-size:6px;font-weight:700;color:#0B2A6B}';
const RULE2 = ".mark139 span{display:inline-block;border-bottom:.5px solid #7A1010;padding-bottom:.5px;padding-left:3px;padding-right:3px;background:#FFFAF2;border-radius:2px}";
const MARK_RE = /<div class="mark139[^"]*"[^>]*><span[^>]*>([^<]*)<\/span><\/div>/g;
const innerText = (html: string) => [...html.matchAll(new RegExp(MARK_RE.source, "g"))].map((m) => m[1]).join("|");
const read = (p: string) => readFileSync(p, "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;
const squash = (s: string) => s.replace(/\r?\n/g, "");

// Pages built as strings in code: file -> number of full pages in it. (HTML e-mails in brand.ts and dev-only tool servers are not pages.)
const CODE_PAGES: Record<string, number> = {
  "apps/edge/src/admin.ts": 1,
  "apps/edge/src/people.ts": 2,
  "packages/billing/src/index.ts": 1,
};

describe("the १३९ mark is on every page", () => {
  // every .html page under apps/web/public, in any sub-folder
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)).map((x) => join(e.name, x)) : e.name.endsWith(".html") ? [e.name] : []);
  const files = walk(PUB);
  test("there are static pages to check", () => { expect(files.length).toBeGreaterThan(30); });

  for (const f of files) {
    test(`${f}: exactly one mark, approved markup and CSS`, () => {
      const html = read(join(PUB, f));
      expect(count(html, 'class="mark139 notranslate"')).toBe(1);
      expect(count(html, MARK)).toBe(1);
      // the CSS: inline in the page, or in a stylesheet the page loads
      let css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
      for (const m of html.matchAll(/href="\/([\w.-]+\.css)[^"]*"/g)) if (existsSync(join(PUB, m[1]!))) css += "\n" + read(join(PUB, m[1]!));
      css = squash(css);
      expect(css).toContain(RULE1);
      expect(css).toContain(RULE2);
    });
  }

  // The mark is the FIRST element after <body> on every static page (audit M3: the exact markup was only counted, so a mark moved to the end of the body still passed).
  test("on every static page the mark is the first thing after <body>", () => {
    for (const f of files) { const html = read(join(PUB, f)); const m = /<body[^>]*>/.exec(html); expect([f, !!m]).toEqual([f, true]); expect([f, html.slice(m!.index + m![0].length).startsWith(MARK)]).toEqual([f, true]); }
  });

  for (const [f, n] of Object.entries(CODE_PAGES)) {
    test(`${f}: ${n} page(s) built in code carry the mark and its CSS`, () => {
      const src = read(join(ROOT, f));
      expect(count(src, "<!doctype html")).toBe(n);
      expect(count(src, 'class="mark139 notranslate"')).toBe(n);
      expect(count(src, MARK)).toBe(n);
      if (src.includes('href="/app.css"')) return; // the page loads app.css, which carries the rules (checked below)
      expect(count(src, RULE1)).toBeGreaterThanOrEqual(1);
      expect(count(src, RULE2)).toBeGreaterThanOrEqual(1);
    });
  }

  // FINAL owner ruling (2 Dec 2026): the mark is ONLY the Devanagari १३९, on every product, web page and e-mail. A static symbol:
  // never Latin or any other script's digits, never in a dictionary or translation file, and translate="no" class="notranslate" keep any language switch off it.
  test("the mark is Devanagari on every page and every page built in code: the text inside it is exactly १३९, never Latin or any other script's digits", () => {
    const sources = [...files.map((f) => join(PUB, f)), ...Object.keys(CODE_PAGES).map((f) => join(ROOT, f)), join(ROOT, "apps/web/tools/site_shell.py"), join(ROOT, "apps/edge/src/site-shell.gen.ts")];
    for (const f of sources) {
      const marks = [...read(f).matchAll(MARK_RE)];
      expect([f, marks.length > 0]).toEqual([f, true]);
      for (const m of marks) expect([f, m[1]]).toEqual([f, "१३९"]);
    }
    for (const bad of ["139", " 139 ", "١٣٩", "๑๓๙", "一三九", "१३9", "१३९ ", "१३९x"]) expect([bad, innerText(`<div class="mark139"><span>${bad}</span></div>`) === "१३९"]).toEqual([bad, false]);
    for (const f of ["og-card.svg", "og-image.svg", "logo.svg", "logo-mark.svg", "favicon.svg"]) if (existsSync(join(PUB, f))) expect([f, />\s*139\s*</.test(read(join(PUB, f)))]).toEqual([f, false]);
  });
  test("every page carries lang=\"hi\" translate=\"no\" class=\"notranslate\" on the mark (already inside the approved markup)", () => {
    for (const f of files) {
      const m = read(join(PUB, f)).match(/<div class="mark139[^"]*"[^>]*>/)![0];
      expect([f, /lang="hi"/.test(m), /translate="no"/.test(m), /class="[^"]*\bnotranslate\b/.test(m)]).toEqual([f, true, true, true]);
    }
  });

  test("the approved numerals, size, weight and colours are exactly as ordered", () => {
    expect(MARK).toContain("१३९");
    for (const part of ["font-size:6px", "font-weight:700", "color:#0B2A6B", "border-bottom:.5px solid #7A1010", "padding-bottom:.5px", "pointer-events:none", "user-select:none", "position:absolute"]) expect(RULE1 + RULE2).toContain(part);
    for (const f of ["app.css", "big.css"]) expect(squash(read(join(PUB, f)))).toContain(RULE1 + RULE2.replace(/^/, ""));
  });
});

// 2 Dec 2026: the Trust page now takes its frame, and the mark with it, from the generated site-shell, so it is checked on what it builds.
import { trustHtml } from "../../edge/src/trust-page";
describe("the १३९ mark on the pages the edge code builds from the shared frame", () => {
  test("trustHtml(): one mark, the approved markup and CSS, right after <body>", () => {
    const html = trustHtml();
    expect(count(html, 'class="mark139 notranslate"')).toBe(1);
    expect(count(html, MARK)).toBe(1);
    expect(squash(html)).toContain(RULE1);
    expect(squash(html)).toContain(RULE2);
    expect(html).toContain('<body class="ck g-bingo">' + MARK);
  });
  test("the generator writes the mark into every page it builds (and into the shared frame for the edge pages)", () => {
    const py = read(join(ROOT, "apps/web/tools/site_shell.py"));
    expect(py).toContain(MARK); expect(py).toContain("#0B2A6B"); expect(py).toContain("#7A1010");
    expect(read(join(ROOT, "apps/edge/src/site-shell.gen.ts"))).toContain(MARK);
  });
});

// 2 Dec 2026 (final ruling): the e-mails. Every HTML e-mail the Worker sends is built by pageHtml() in brand.ts (header, rows, footer), so the mark is at the top of that one wrapper.
import { MAIL_MARK, MAIL_MARK_TEXT, withMarkText, pageHtml, plainToHtml } from "../../edge/src/brand";
import { aiLinkMail, coHostLinkMail, helpDeskPublishedMail, hostLinkMail, newUseAlertMail, signInMail } from "../../edge/src/mails";
describe("the १३९ mark at the top of every e-mail", () => {
  const MAIL_RE = /<body[^>]*>(<div class="notranslate" lang="hi" translate="no" aria-hidden="true" data-mark="deva" style="[^"]*"><span style="[^"]*">([^<]*)<\/span><\/div>)/;
  const mails: [string, string][] = [
    ["pageHtml", pageHtml("t", "<tr><td>x</td></tr>", "https://x.example")],
    ["plainToHtml", plainToHtml("t", "Hello\n\nThere", "https://x.example")],
    ["aiLinkMail", aiLinkMail("https://x.example", "KEY", "start", 3_600_000).html],
    ["coHostLinkMail", coHostLinkMail("https://x.example", "KEY", "owner@x.example", 3_600_000).html],
    ["hostLinkMail", hostLinkMail("https://x.example", "KEY", "Asha", "e1").html],
    ["signInMail", signInMail("https://x.example", "123456", "tok").html],
    ["newUseAlertMail", newUseAlertMail({ when: "now", country: "India", program: "p", kind: "AI", origin: "https://x.example" } as never).html],
  ];
  test("each e-mail starts with the Devanagari mark right after <body>: small, centred, inline styles, lang hi, translate no, class notranslate", () => {
    for (const [name, html] of mails) {
      const m = html.match(MAIL_RE);
      expect([name, !!m]).toEqual([name, true]);
      expect([name, m![2]]).toEqual([name, "१३९"]);
      expect([name, count(html, 'data-mark="deva"')]).toEqual([name, 1]);
      expect([name, html.indexOf(MAIL_MARK) > 0 && html.indexOf(MAIL_MARK) < html.indexOf("<table")]).toEqual([name, true]);
    }
    expect(MAIL_MARK).toContain("text-align:center"); expect(MAIL_MARK).toContain("font-size:6px");
  });
  test("the marker attribute in an e-mail has no Latin digits (L1)", () => { expect(MAIL_MARK).not.toMatch(/data-mark="[^"]*[0-9]/); });
  test("the plain-text part of every e-mail starts with the same Devanagari mark, once (H1)", () => {
    expect(MAIL_MARK_TEXT).toBe("१३९");
    for (const t of ["Hello\n\nThere", "१३९\n\nHello", ""]) { const m = withMarkText(t); expect([t, m.startsWith("१३९\n\n"), count(m, "१३९")]).toEqual([t, true, 1]); expect(withMarkText(m)).toBe(m); }
    expect(/[0-9]/.test(MAIL_MARK_TEXT)).toBe(false);
    const pay = read(join(ROOT, "apps/edge/src/pay.ts"));
    expect(pay).toMatch(/async function sendMail[\s\S]*?withMarkText\(withFooter[\s\S]*?async function sendReportMail/);
    expect(pay).toMatch(/async function sendReportMail[\s\S]*?withMarkText\(withFooter/);
  });
  test("pageHtml() in brand.ts is the only place an e-mail document is opened (so none can miss the mark)", () => {
    const src = read(join(ROOT, "apps/edge/src/brand.ts"));
    expect(count(src, "<!doctype html")).toBe(1);
    expect(src).toMatch(/<body style="[^"]*">\$\{MAIL_MARK\}/);
    for (const f of ["mails.ts", "pay.ts", "ai-link.ts", "cancel.ts", "partners.ts", "helpdesk.ts", "lifecycle.ts"]) {
      const p = join(ROOT, "apps/edge/src", f);
      if (existsSync(p)) expect([f, /<!doctype html|<body[ >]/i.test(read(p))]).toEqual([f, false]);
    }
  });
  test("a Latin or other-digit mark in an e-mail is caught by the checker", () => {
    for (const bad of [MAIL_MARK.replace("१३९", "139"), MAIL_MARK.replace("१३९", "١٣٩")]) expect(!!("<body>" + bad).match(MAIL_RE) && ("<body>" + bad).match(MAIL_RE)![2] === "१३९").toBe(false);
  });
});

// The mark is never text a language file can hold: no dictionary, message catalog, JSON, script or Worker text outside the page frames carries it.
describe("the १३९ mark is in no translation file or dictionary", () => {
  const ALLOWED = new Set(["apps/edge/src/admin.ts", "apps/edge/src/people.ts", "apps/edge/src/site-shell.gen.ts", "apps/edge/src/brand.ts", "apps/edge/src/pay.ts", "apps/web/tools/site_shell.py", "packages/billing/src/index.ts"]);
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === "node_modules" || e.name === "__pycache__" || e.name === "test" ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  const text = (f: string) => /\.(js|ts|json|mjs|cjs|txt|md|py|yaml|yml|toml|csv)$/.test(f);
  const offenders = (roots: string[]) => roots.flatMap((r) => walk(join(ROOT, r))).filter(text).map((f) => f.slice(ROOT.length + 1).replace(/\\/g, "/")).filter((f) => !ALLOWED.has(f) && /१३९|mark139/.test(read(join(ROOT, f))));
  test("no script, JSON, Worker text or package file other than the page frames contains the mark", () => {
    expect(offenders(["apps", "packages", "tools"]).filter((f) => !/^apps\/web\/public\/(app|big)\.css$/.test(f))).toEqual([]);
  });
  test("the checker catches a mark planted inside a dictionary", () => {
    const planted = '{"hi":{"title":"१३९"}}';
    expect(/१३९|mark139/.test(planted)).toBe(true);
  });
});
