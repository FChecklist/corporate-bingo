// Terms boxes. A person ticks a box that is never ticked in advance; the page keeps its button disabled until every box of that point is ticked,
// and THIS file makes the server refuse the request without the tick, so a script cannot skip it.
//   - the request carries   consent: { v: "<Terms version>", boxes: ["A", "B"] }
//   - without the current version and every box of the point the answer is HTTP 400 { error, code: "consent-required", kind, version }
//   - every acceptance is one row in consent_log: who (an opaque id), which point, which game or payment, the Terms version, the boxes, a hash of the exact wording shown, the time.
//     No IP address, no browser details and no phone number are ever stored here.
//   - the rows of a participant (K4) are erased with the game's other participant data (lifecycle.ts); an organizer's rows are kept as the record of what they accepted.
import { TERMS_VERSION, PREVIOUS_TERMS_VERSIONS } from "./brand";
import TEXT from "./consent-text.json";
import { NOTICE_TEXT } from "../../../vendor/game-core/packages/wording/src/consent";
import type { D1 } from "./worker";

import { ID_CONSENT_VERSION } from "./owner28";
export type ConsentKind = "K1" | "K2" | "K3" | "K4" | "K5" | "K6" | "K9";
/** The current Terms version (one constant: brand.ts). */
export const CONSENT_VERSION = TERMS_VERSION;
export const CONSENT_TEXT = TEXT as Record<string, any>;

/** The box ids of a point in order, e.g. K1 -> ["A", "B"]. */
export const boxesOf = (kind: ConsentKind): string[] => Object.keys(CONSENT_TEXT[kind] ?? {});
/** The exact wording of a point's boxes, in order. */
export const wordingOf = (kind: ConsentKind): string[] => boxesOf(kind).map((id) => CONSENT_TEXT[kind][id] as string);

export const CONSENT_SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS consent_log (id TEXT PRIMARY KEY, subject TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT, version TEXT NOT NULL, boxes TEXT NOT NULL, text_hash TEXT NOT NULL, at_ms INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS consent_log_ref ON consent_log (kind, ref)`,
  `CREATE INDEX IF NOT EXISTS consent_log_subject ON consent_log (subject, kind, version)`,
];

const encoder = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
/** The exact text a point shows that the proof is made of. K3 (payment) shows its approved sentence on the page (consent.js, data-cbc-text="K3"); every other point shows the notice line. */
export const shownText = (kind: ConsentKind): string => (kind === "K3" ? wordingOf("K3")[0] ?? NOTICE_TEXT : NOTICE_TEXT);
/** The proof of what was shown: sha256 of shownText(kind) (no tick-boxes since 1 Nov 2026: going ahead is the agreement). Hashes the same string the buyer sees. */
export const wordingHash = async (kind: ConsentKind): Promise<string> => hex(await crypto.subtle.digest("SHA-256", encoder.encode(shownText(kind))));

/** The proof for ID joining: the sentence the join page shows (consent-text.json K4ID). */
export const idWordingHash = async (): Promise<string> => hex(await crypto.subtle.digest("SHA-256", encoder.encode(wordingOf("K4ID" as ConsentKind)[0] ?? NOTICE_TEXT)));

/** REG-S0429: the sentence shown, and hashed, when a list of IDs (no names, no mobile numbers) is added to a game where people get in by ID (consent-text.json K6ID).
 *  The console sends this version only when it has shown that sentence. Lists with names or numbers, and every older record, keep the K6 wording. */
export const ID_LIST_CONSENT_VERSION = "2026-12-29-id";
export const idListHash = async (): Promise<string> => hex(await crypto.subtle.digest("SHA-256", encoder.encode(wordingOf("K6ID" as ConsentKind)[0]!)));
/** True only for a game where people get in by ID and a page that says it showed the ID sentence. */
export const isIdList = (b: any, mode: string): boolean => mode === "id" && b?.consent?.v === ID_LIST_CONSENT_VERSION;

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** null when the request carries the current Terms version and every box of this point; otherwise the answer to send (HTTP 400, code consent-required). */
export function consentMissing(b: any, kind: ConsentKind): Response | null {
  const c = b?.consent, need = boxesOf(kind);
  const given: unknown[] = Array.isArray(c?.boxes) ? c.boxes : [];
  if (c && typeof c === "object" && (c.v === CONSENT_VERSION || (kind === "K4" && c.v === ID_CONSENT_VERSION) || (kind === "K6" && c.v === ID_LIST_CONSENT_VERSION) || c.v === "2026-12-12" /* a phone still holding the last consent.js */) && need.length > 0 && need.every((id) => given.includes(id))) return null;
  return json({ error: "Please press the button again to go on.", code: "consent-required", kind, version: CONSENT_VERSION }, 400);
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join("");
/** Stores one acceptance. `subject` is an opaque id (the organizer, or the participant's seat), `ref` the game or payment it is about. */
export async function recordConsent(db: D1, o: { subject: string; kind: ConsentKind; ref: string | null; now: number; idJoin?: boolean; idList?: boolean }): Promise<void> {
  await db.prepare("INSERT INTO consent_log(id,subject,kind,ref,version,boxes,text_hash,at_ms) VALUES(?,?,?,?,?,?,?,?)")
    .bind(newId(), o.subject, o.kind, o.ref, o.idList ? ID_LIST_CONSENT_VERSION : o.idJoin ? ID_CONSENT_VERSION : CONSENT_VERSION, boxesOf(o.kind).join(","), o.idList ? await idListHash() : o.idJoin ? await idWordingHash() : await wordingHash(o.kind), o.now).run();
}

/** Has this subject ticked this point under the current Terms version (or an earlier one still honoured, PREVIOUS_TERMS_VERSIONS)? (Pass `anyVersion` to ask only whether they ever did.) */
export async function hasConsent(db: D1, subject: string, kind: ConsentKind, anyVersion = false): Promise<boolean> {
  const r = anyVersion
    ? await db.prepare("SELECT 1 AS x FROM consent_log WHERE subject=? AND kind=? LIMIT 1").bind(subject, kind).first()
    : await db.prepare(`SELECT 1 AS x FROM consent_log WHERE subject=? AND kind=? AND version IN (${[CONSENT_VERSION, ID_CONSENT_VERSION, ...PREVIOUS_TERMS_VERSIONS].map(() => "?").join(",")}) LIMIT 1`).bind(subject, kind, ...[CONSENT_VERSION, ID_CONSENT_VERSION, ...PREVIOUS_TERMS_VERSIONS]).first();
  return !!r;
}
