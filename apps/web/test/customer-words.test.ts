// 1.8.0 (2 Dec 2026): the owner's word rules, checked on every text a customer is shown that is NOT a static page:
// the screens the browser draws by script (apps/web/public/*.js), the text the Worker builds (apps/edge/src/*.ts: error texts, e-mails,
// the report PDF, the AI instructions) and the shared packages. The static pages are checked by games-standard-1-8-0.test.ts and, for
// "free" and "players", at the bottom of this file.
//
// What is read: only the text inside string and template literals (comments are not read, so a developer note never fails this test).
// What is skipped: SQL (it names the real table "engagement", which is a name and not a word shown to anyone), and a string that is one lower-case
// token (a code, a key or a class name such as "erase", "player" or "free": those are names, not sentences).
// Left out: the vendored console bridge copy (see VENDORED below) and consent.js: its agreed consent wording is version-stamped and hashed for the proof of consent, so changing a word there
// is a consent-version change that only the owner can order (listed in CHANGELOG.md under "Known").
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const ROOT = join(import.meta.dir, "../../..");
const PUB = join(ROOT, "apps/web/public");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return n === "node_modules" || n === "test" ? [] : statSync(p).isDirectory() ? walk(p) : [p]; });
const EXCLUDED = ["consent.js"]; // see the note above
const SCRIPT_FILES = walk(PUB).filter((f) => f.endsWith(".js") && !EXCLUDED.includes(f.slice(PUB.length + 1)));
const VENDORED = "apps/edge/src/console-bridge/"; // copied byte for byte from the console repository and guarded by bridge-copy.test.ts: a word there is changed in that repository and copied again (listed in CHANGELOG.md under "Known")
const WORKER_FILES = walk(join(ROOT, "apps/edge/src")).filter((f) => f.endsWith(".ts") && !f.slice(ROOT.length + 1).split(String.fromCharCode(92)).join("/").startsWith(VENDORED));
const PACKAGE_FILES = walk(join(ROOT, "packages")).filter((f) => /[\\/]src[\\/].*\.ts$/.test(f) && !/\.test\.ts$/.test(f));
const FILES = [...SCRIPT_FILES, ...WORKER_FILES, ...PACKAGE_FILES];

// A literal is SQL only when it reads like a statement or a clause (it starts with a SQL verb or clause word, or holds a statement shape). A sentence that merely has an upper-case FROM or UPDATE in it is read.
const SQL = /^\s*(SELECT|INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|PRAGMA|WITH|FROM|WHERE|JOIN|LEFT JOIN|ORDER BY|GROUP BY|SET|VALUES|AND|OR|ON)(?=\s)|\b(INSERT (OR \w+ )?INTO|DELETE FROM|UPDATE \w+ SET|CREATE (UNIQUE )?(TABLE|INDEX)|ALTER TABLE|DROP (TABLE|INDEX)|SELECT [\w*,.() ]+ FROM \w+)\b/;
const KINDS = new Set<number>([ts.SyntaxKind.StringLiteral, ts.SyntaxKind.NoSubstitutionTemplateLiteral, ts.SyntaxKind.TemplateHead, ts.SyntaxKind.TemplateMiddle, ts.SyntaxKind.TemplateTail]);

// Only real HTML and SVG tags are taken out of a literal. Angle brackets round other words ("<earlier game id>", a placeholder in an instruction to an AI) are text a person reads.
const ELEMENTS = "a|abbr|article|aside|audio|b|big|blockquote|body|br|button|canvas|center|circle|cite|code|dd|defs|details|dialog|div|dl|dt|em|fieldset|figure|font|footer|form|g|h[1-6]|head|header|hr|html|i|iframe|img|input|kbd|label|legend|li|link|main|mark|meta|nav|noscript|ol|option|output|p|path|picture|pre|progress|q|rect|s|samp|script|section|select|small|source|span|strong|style|sub|summary|sup|svg|symbol|table|tbody|td|template|text|textarea|th|thead|time|title|tr|tt|u|ul|use|var|video|wbr";
const TAG = new RegExp("<(?:/?(?:" + ELEMENTS + ")(?=[\\s/>])[^>]*|!--[\\s\\S]*?--)>", "gi");
const TAG_NAME = new RegExp("^<(?:" + ELEMENTS + ")(?=[\\s/>])", "i");
// Attributes whose value is a technical code, never read by a person.
const TECH_ATTR = /^(href|src|srcset|sizes|class|id|style|type|name|for|rel|action|method|target|role|d|viewbox|points|transform|xmlns|pattern|autocomplete|inputmode|accept|crossorigin|loading|decoding|lang|dir|fill|stroke|width|height|x|y|cx|cy|r|rx|ry|min|max|step|maxlength|tabindex|data-t|data-k|data-id|data-cur|data-ck-mode)$/i;
// Attributes that always carry words, even one word. (value is not here: it is a code on a radio button or an option; a value of several words is read by the rule above.)
const WORD_ATTR = /^(alt|title|aria-label|aria-description|placeholder|content|label|data-tip|data-label|data-title|data-text|data-msg|data-hint)$/i;
/** What a person can read in one literal: the text outside tags, plus the text of every attribute that carries words (labels, titles, alt, meta content, value, data-tip, data-label ...). */
const readable = (lit: string) => {
  const words: string[] = [];
  for (const tag of lit.match(TAG) ?? []) {
    if (!TAG_NAME.test(tag)) continue;
    for (const m of tag.matchAll(/\s([A-Za-z][\w:-]*)="([^"]*)"/g)) { const n = m[1]!, v = m[2]!; if (WORD_ATTR.test(n) || (!TECH_ATTR.test(n) && /\s/.test(v.trim()))) words.push(v); }
  }
  return (lit.replace(TAG, " ") + " " + words.join(" ")).replace(/&#8377;/g, "₹").replace(/\s+/g, " ").trim();
};
/** Every customer string of one file: [line, text]. Comments are not part of the syntax tree's strings, so they are never read. */
export const customerStrings = (file: string, source = readFileSync(file, "utf8")): [number, string, string][] => {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const out: [number, string, string][] = [];
  const visit = (n: ts.Node) => {
    if (KINDS.has(n.kind)) {
      const lit = (n as ts.StringLiteral).text;
      if (!SQL.test(lit)) out.push([sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, readable(lit), lit]);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
};

/** The banned words. `names: true` = the rule also reads one-word lower-case strings (we, our, us can never be a name). */
const RULES: { id: string; re: RegExp; why: string; strip?: RegExp; names?: boolean }[] = [
  { id: "we-our-us", re: /\b(We|we|Our|our|Us|us|ours|We['’](ll|ve|re))\b/, why: "no we / our / us: say it in the third person or with 'the system'", names: true },
  { id: "erase", re: /\b[Ee]ras(e|ed|es|ing|ure)\b/, strip: /(?:action\W{0,3}|do=|[/|])erase\b/g, why: "never 'erase': say 'auto-deleted' for a timer and 'deleted' for a person's action (the API word in {action: erase} is a name and is allowed)" },
  { id: "engagement", re: /\b[Ee]ngag(e|ed|es|ing|ement|ements)\b/, why: "never 'engagement': say 'game'" },
  { id: "players", re: /\b[Pp]layers?\b/, why: "say 'participants', not 'players'" },
  { id: "rs", re: /\bRs\.?\s?\d/, why: "money is written with the rupee sign, never 'Rs'", names: true },
  { id: "100,000", re: /100,000/, why: "no '100,000' size boast", names: true },
  { id: "free", re: /\b[Ff]ree\b/, strip: /Free up to 10 people/g, why: "the only free wording is 'Free up to 10 people'" },
];

const violations = (file: string, source?: string) => {
  const found: string[] = [];
  for (const [line, text, raw] of customerStrings(file, source)) {
    const oneToken = !/\s/.test(text) && !/^[A-Z]/.test(text) && !/[<=]/.test(raw); // a one-word code, key or class name; a word inside markup (alt="players") is read
    for (const r of RULES) {
      if (oneToken && !r.names) continue;
      const own = text.replace(/When a player presses Claim/g, " "); // the owner's own wording of fact 6 (29 Dec 2026), quoted word for word
      const t = r.strip ? own.replace(r.strip, " ") : own;
      if (r.re.test(t)) found.push(`${file.slice(ROOT.length + 1)}:${line} [${r.id}] ${text.slice(0, 110)}`);
    }
  }
  return found;
};

describe("customer words in the scripts, the Worker text and the shared packages", () => {
  test("the scan really reads the big files (so an empty result means clean, not blind)", () => {
    expect(SCRIPT_FILES.length).toBeGreaterThan(40); expect(WORKER_FILES.length).toBeGreaterThan(40); expect(PACKAGE_FILES.length).toBeGreaterThan(5);
    for (const f of ["apps/web/public/zc.js", "apps/web/public/z.js", "apps/web/public/guide.js", "apps/web/public/rights.js", "apps/edge/src/ai-link.ts", "apps/edge/src/admin.ts", "apps/edge/src/worker.ts"])
      expect([f, customerStrings(join(ROOT, f)).length > 20]).toEqual([f, true]);
    expect(EXCLUDED).toEqual(["consent.js"]);
  });
  test("no customer string says we / our / us, erase, engagement, players, Rs 123, 100,000 or a free wording other than 'Free up to 10 people'", () => {
    const all = FILES.flatMap((f) => violations(f));
    expect(all).toEqual([]);
  });
  test("the checker itself catches each banned word, and passes the allowed ones", () => {
    const bad = ['"We could not open this"', '"Your data was erased"', '"Nobody is allowed to see it, not even us."', '"This engagement is full."', '"Players never pay."', '"Pay Rs 500 now"', '"up to 100,000 people"', '"Try a free demo first"', "`Publishing is free for ${n} people`", '"<p>Our promise</p>"', '"<input placeholder=\\"Players name\\">"'];
    for (const s of bad) expect([s, violations("x.js", `const a = ${s};`).length > 0]).toEqual([s, true]);
    const good = ['"Free up to 10 people"', '"The service could not be reached."', '"Your data is auto-deleted within 24 hours."', '"Participants never pay."', '"This game is full."', '"A rupee price is ₹4,872"', '"POST {api}/z/{id}/control/request with {action: erase}"', '"erase"', '"player"', '"free"', '"SELECT * FROM engagement WHERE id=?"'];
    for (const s of good) expect([s, violations("x.js", `const a = ${s};`)]).toEqual([s, []]);
    expect(violations("x.js", "// We could not, our erased engagement, free players\nconst a = 1;")).toEqual([]); // comments are not read
  });
});

describe("customer words on the static pages: no 'players' and no free wording but the one", () => {
  const visible = (html: string) => {
    const attrs = [...html.matchAll(/(?:content|alt|aria-label|title|placeholder)="([^"]*)"/g)].map((m) => m[1]).join(" ");
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join(" ");
    const body = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ");
    return (body + " " + attrs + " " + ld).replace(/&#8377;/g, "₹").replace(/\s+/g, " ");
  };
  const PAGES = readdirSync(PUB).filter((f) => f.endsWith(".html")).concat(["llms.txt"]);
  test("every page and llms.txt", () => {
    expect(PAGES.length).toBeGreaterThan(35);
    const bad: string[] = [];
    for (const f of PAGES) {
      const t = visible(readFileSync(join(PUB, f), "utf8")).replace(/Free up to 10 people/g, " ").replace(/free from any claim/g, " ").replace(/When a player presses Claim/g, " ");
      if (/\b[Pp]layers?\b/.test(t)) bad.push(`${f}: players`);
      if (/\b[Ff]ree\b/.test(t)) bad.push(`${f}: free`);
    }
    expect(bad).toEqual([]);
  });
});

// Audit round of 3 Dec 2026: gaps found by planting. Each of these forms slipped through before; each is caught now.
describe("the checker reads angle-bracket words, meta and data attributes, one-word alt text, and sentences with an upper-case SQL word", () => {
  const caught = ['"{from: <earlier engagement id>}"', '"{from: <our earlier game id>}"', `'<meta name="description" content="We help your team">'`, `'<input value="Our team" data-tip="we help">'`, `'<span data-label="We help you"></span>'`,
    `'<img alt="players" src="/a.png">'`, '"Messages FROM us arrive at once"', '"UPDATE: we fixed it"'];
  test("each planted form is caught", () => { for (const s of caught) expect([s, violations("x.js", `const a = ${s};`).length > 0]).toEqual([s, true]); });
  test("code is still skipped: a radio value, a class name, a link and real SQL", () => {
    for (const s of [`'<input type="radio" name="k" value="erasure"> Delete me'`, `'<div class="players" id="we" data-k="us"></div>'`, `'<a href="/players/we">Open</a>'`, '"SELECT * FROM engagement WHERE id = ?"', '"UPDATE engagement SET cap = ?"', '" FROM engagement e WHERE e.id=?"']) expect([s, violations("x.js", `const a = ${s};`)]).toEqual([s, []]);
  });
  test("the public release list (served at /api/releases) is read in the same way: titles and every change", () => {
    const rel = JSON.parse(readFileSync(join(ROOT, "apps/edge/src/releases.json"), "utf8")) as { version: string; title: string; changes: string[] }[];
    expect(rel.length).toBeGreaterThan(10);
    const bad: string[] = [];
    for (const r of rel) for (const t of [r.title, ...r.changes]) for (const rule of RULES) { const x = rule.strip ? t.replace(rule.strip, " ") : t; if (rule.re.test(x) || /\b139\b/.test(t)) bad.push(`${r.version} [${rule.id}] ${t.slice(0, 90)}`); }
    expect(bad).toEqual([]);
  });
});
