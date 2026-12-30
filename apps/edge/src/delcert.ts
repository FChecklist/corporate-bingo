// Project CORP_TAMBOLA, 30 Dec 2026, G-01: the "Deletion certificate" HR can file as proof that participant data was deleted.
// It holds counts, times and the route only: never a name, number or ID. It is one kv note per game (no database change).

export const CERT_MARK = "delcert/";
export interface CertEntry { ref: string; at: number; by: string; participants: number; invited: number }
export interface Cert { eid: string; name: string; entries: CertEntry[] }

const ROUTES: Record<string, string> = { organizer: "Delete button used by the organiser", email: "Request by e-mail" };
const route = (by: string) => ROUTES[by] ?? "Automatic deletion";
const stamp = (ms: number, offsetMin: number) => new Date(ms + offsetMin * 60_000).toISOString().slice(0, 19).replace("T", " ");

/** Read BEFORE the deletion (to count), and returns the statement to run in the SAME batch as the deletion.
 *  A later delete that finds nothing adds nothing, so pressing delete twice never makes a second certificate. */
export async function certStatements(env: any, eid: string, now: number, by: string): Promise<any[]> {
  const count = async (table: string) => Number((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE eid=?`).bind(eid).first())?.n ?? 0);
  const participants = await count("participant"), invited = await count("person");
  const old = await readCert(env, eid);
  if (old && !participants && !invited) return [];
  const g = await env.DB.prepare("SELECT config FROM engagement WHERE id=?").bind(eid).first();
  let name = eid; try { name = JSON.parse(g?.config ?? "{}").name || eid; } catch { /* the game number is enough */ }
  const ref = "DEL-" + eid + "-" + stamp(now, 0).slice(0, 10).replace(/-/g, "") + "-" + ((old?.entries.length ?? 0) + 1);
  const cert: Cert = { eid, name, entries: [...(old?.entries ?? []), { ref, at: now, by, participants, invited }] };
  return [env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(CERT_MARK + eid, JSON.stringify(cert))];
}

export async function readCert(env: any, eid: string): Promise<Cert | null> {
  const row = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(CERT_MARK + eid).first();
  if (!row) return null;
  try { return JSON.parse(row.v) as Cert; } catch { return null; }
}

/** The certificate as plain text: the same words in the console, the download and the e-mail. */
export function certText(c: Cert): string {
  return [
    "Deletion certificate",
    `Game: ${c.name} (game number ${c.eid})`,
    ...c.entries.map((e) => [
      `Reference: ${e.ref}`,
      `Deleted on: ${stamp(e.at, 0)} UTC / ${stamp(e.at, 330)} IST`,
      `Route: ${route(e.by)}`,
      `Participant records deleted: ${e.participants}`,
      `Invite list entries deleted: ${e.invited}`,
    ].join("\n")),
    "Kept for 365 days: the winners record (ticket number, prize, time) and the name, mobile number (where given) or ID that each winner confirmed for the prize hand-over. The organiser's own details and the game settings stay with the organiser's account.",
  ].join("\n\n");
}
