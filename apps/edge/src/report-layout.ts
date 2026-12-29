// The game report the organizer receives by e-mail: one PDF with the statistics, the prizes and winners (by card seat), the invite tree and a plain statement of what
// is deleted and when. This file only lays data out; it knows nothing about the database (see lifecycle.ts for where the data comes from).
// WO-14b (1.9.6, 2026-12-24, REG-S0396): the owner rule says the report has NO row for any individual participant, so no participant's name or mobile number is
// printed anywhere in it: not in a list, not in the invite tree, not with a winner (the winners record holds the card seat only). Even if an older stored copy of
// the data still carries a name or a number, nothing here reads those fields.
import { BRAND } from "./brand";
import { GOLD, NAVY, PdfDoc, WHITE } from "./pdf";

export interface ReportPerson { seat: number | null; joinedMs: number | null; late: boolean; role: string | null; invitedBy: number | null; onRoster: boolean; joined: boolean; /** the list this person is on: Organizer, Host <name>, Co-host <name> (a guest's own invitees show under that guest) */ via?: string | null; /** who let them in from the waiting room or put them back */ admittedBy?: string | null; removed?: boolean }
export interface ReportWinner { seat: number | null; role: string | null; verified: boolean; callNo: number | null; atMs: number | null; /** the winner confirmed their hand-over details on their own phone after the game (the details themselves are not in the report) */ confirmed?: boolean; /** the date the organizer ticked 'prize given' */ given?: string | null }
export interface ReportPrize { round: number; label: string; text: string; winners: ReportWinner[] }
export interface Agg { joined: number; onRoster: number; notJoined: number; late: number; viaInvite: number; inviters: number; topInviter: [number, number] | null; roles: number; joinedInTime: number; firstJoinMs: number | null }
export const emptyAgg = (): Agg => ({ joined: 0, onRoster: 0, notJoined: 0, late: 0, viaInvite: 0, inviters: 0, topInviter: null, roles: 0, joinedInTime: 0, firstJoinMs: null });
export interface ReportData {
  /** The organizer's time zone (an IANA name); India time when absent. */ tz?: string;
  engagementId: string; organizerEmail: string; sentAtMs: number;
  scheduledMs: number; firstNumberMs: number; endMs: number; endReason: string; wasHeld: boolean;
  rounds: number; callSeconds: number; hostCalled?: boolean; noNumberCalled?: boolean; ticketsPerPerson: number; cap: number; inviteOnly: boolean; numbersCalled: number;
  people: ReportPerson[];
  prizes: ReportPrize[];
  lucky: { title: string; winners: ReportWinner[] }[];
  /** Participants present at chosen call numbers of round 1. */
  timeline: { callNo: number; atMs: number; present: number; late: number }[];
  breaks: { after: number; kind: string; title: string }[];
  personalDeleteAtMs: number; fullDeleteAtMs: number;
  /** Totals about the people, when the list itself is spread over several PDFs. */
  agg?: Agg; omitPeople?: boolean; totalPeople?: number;
  /** What is on record for section 3b (report-log.ts): claims by card number, the numbers really called and the saved game log. Absent for a game that did not start. */
  log?: { claimsKept: boolean; claims: { atMs: number; seat: number | null; prize: string; round: number; number: number; won: boolean }[]; claimsMore: number; numbersCalled: number | null; events: { atMs: number; text: string }[] };
  /** The organizer's own company name and logo (a data URL). The report page turns the logo into raw pixels (`logoPix`) before laying the PDF out. */
  brand?: { name?: string; logo?: string }; logoPix?: { w: number; h: number; hex: string };
}

import { DEFAULT_TZ, zoneAbbr, zoneDate, zoneFull, zoneParts } from "./tz";
const p2 = (n: number) => String(n).padStart(2, "0");
/** "Sat 03 Oct 2026, 21:14:05 IST" (in the organizer's time zone when one is given) */
export const istFull = (ms: number, tz: string = DEFAULT_TZ) => zoneFull(ms, tz);
/** "Mon 04 Oct 2027" */
export const istDate = (ms: number, tz: string = DEFAULT_TZ) => zoneDate(ms, tz);
const utcFull = (ms: number) => { const d = new Date(ms); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} UTC`; };
const hm = (ms: number, tz: string = DEFAULT_TZ) => { const d = zoneParts(ms, tz); return `${p2(d.h)}:${p2(d.mi)}:${p2(d.s)}`; };
const dur = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 3600)} h ${p2(Math.floor((s % 3600) / 60))} min`; };

export function layoutReport(d: ReportData): Uint8Array {
  const pdf = new PdfDoc();
  pdf.footer = `Corporate Bingo  |  Game ${d.engagementId}  |  sent ${istFull(d.sentAtMs, d.tz)}`;

  // ---- title band
  pdf.rect(0, pdf.H, pdf.W, 92, NAVY); pdf.rect(0, pdf.H - 92, pdf.W, 3, GOLD);
  if (d.logoPix) pdf.logo(d.logoPix, pdf.W - pdf.M - 64, pdf.H - 14, 64, 64); // the organizer's logo, on a white tile at the right of the band
  pdf.y = pdf.H - 28;
  pdf.para(d.brand && d.brand.name ? `${d.brand.name} | Corporate Bingo` : "Corporate Bingo", { font: "F2", size: 11, color: GOLD, gap: 2 });
  pdf.para("Complete game report", { font: "F2", size: 22, color: WHITE, gap: 2 });
  pdf.para(`Game ${d.engagementId}   |   ${d.people.length} people   |   ${d.prizes.reduce((n, p) => n + p.winners.length, 0)} prize wins`, { size: 9.5, color: WHITE });
  pdf.y = pdf.H - 92 - 16;

  pdf.box("Sent to you", [
    `E-mail address: ${d.organizerEmail}`,
    `Sent on: ${istFull(d.sentAtMs, d.tz)}  (${utcFull(d.sentAtMs)})`,
    "This PDF holds the statistics, the prizes, the winners by card number and the invite tree by card number. It has no participant's name or mobile number. Please keep it safe: it cannot be made again after the link closes.",
  ], [0.93, 0.96, 1], NAVY);

  pdf.box("What is kept, and what is deleted", [
    `Within 24 hours of the game ending, and no later than ${istFull(d.personalDeleteAtMs, d.tz)}, every participant's name, mobile number, join record, card assignment and game link record is auto-deleted from the system. After that nobody at Corporate Bingo, and nothing in the software or database, holds them. Details of winners are the exception: they are kept 365 days.`,
    "For 365 days, only these are kept: (1) the details of the organizer, host and co-hosts (name, e-mail, mobile number); (2) the winners record: which prize, which round, at what time, and the card number; and (3) the name (and mobile number, if given) each winner confirmed for the prize hand-over, with the date it was given. The winners record itself holds no names or numbers.",
    `Everything about this game, including those two records, is auto-deleted at 00:00 hours (IST) on ${istDate(d.fullDeleteAtMs)}, which is the end of the 365th day. Billing data is kept for audit and tax reasons.`,
    "You can reuse the people list in another game until it is auto-deleted (the reuse button in your console).",
  ]);

  // ---- 1 summary
  pdf.h1("1. The game");
  pdf.table([{ head: "Item", width: 32 }, { head: "Detail", width: 78 }], [
    ["Scheduled time you gave", istFull(d.scheduledMs, d.tz)],
    ["First number called", d.wasHeld ? "The game did not start (see note below)" : d.noNumberCalled ? "No number was called" : istFull(d.firstNumberMs, d.tz) + (d.hostCalled ? "" : "  (2 minutes after the scheduled time)")],
    ["Game ended", `${istFull(d.endMs, d.tz)}`],
    ["How it ended", d.endReason],
    ["Playing time", d.wasHeld ? "-" : dur(d.endMs - d.firstNumberMs)],
    ["Rounds", String(d.rounds)],
    ["Numbers called in the last round", String(d.numbersCalled)],
    ["Call speed", d.hostCalled ? "a Host or the Organizer pressed for each number" : `one number every ${d.callSeconds} seconds`],
    ["Cards per person", String(d.ticketsPerPerson)],
    ["Participant limit", `${d.cap}${d.inviteOnly ? "  (invitation only)" : ""}`],
  ]);
  if (d.wasHeld) pdf.para("Note: this game was not started (for example it was not paid for by its start time), so no numbers were called.", { size: 9 });
  if (d.breaks.length) { pdf.h2("Brand breaks"); pdf.table([{ head: "After number", width: 13, align: "r" }, { head: "Kind", width: 10 }, { head: "Title", width: 60 }], d.breaks.map((b) => [String(b.after), b.kind, b.title])); }

  // ---- 2 participants over time
  pdf.h1("2. How many people were in the game");
  pdf.para("Counted at chosen numbers of round 1. 'Late' are people who joined after the first number was called: they see only the numbers called from 90 seconds after they joined, and prizes already awarded are gone for them.", { size: 9, gap: 4 });
  pdf.table([{ head: "At number", width: 10, align: "r" }, { head: `Time (${zoneAbbr(d.firstNumberMs || d.scheduledMs, d.tz)})`, width: 12 }, { head: "People", width: 8, align: "r" }, { head: "Of them late", width: 12, align: "r" }], d.timeline.map((t) => [String(t.callNo), hm(t.atMs, d.tz), String(t.present), String(t.late)]), { zebra: true });

  // ---- 3 prizes and winners
  pdf.h1("3. Prizes and winners");
  { const t0 = d.prizes.length, w0 = d.prizes.filter((p) => p.winners.length).length;
  pdf.para(`${t0} prize lines were set up; ${w0} were won (${t0 - w0} not won).`, { size: 9.5, gap: 4 }); }
  for (const pr of d.prizes) {
    pdf.h2(`${d.rounds > 1 ? `Round ${pr.round}  |  ` : ""}${pr.label}${pr.text ? `   -   ${pr.text}` : ""}`);
    if (!pr.winners.length) { pdf.para("Not won.", { size: 9, color: [0.4, 0.43, 0.48] }); continue; }
    // a winner is shown by card seat only (no name, no mobile number): the winners record holds the seat, not the person
    pdf.table([{ head: "Card", width: 6, align: "r" }, { head: "At call", width: 9, align: "r" }, { head: "Time", width: 10 }, { head: "Role", width: 14 }, { head: "Agreed by", width: 11 }, { head: "Prize given", width: 18 }],
      pr.winners.map((w) => [w.seat === null ? "-" : String(w.seat), w.callNo === null ? "-" : String(w.callNo), w.atMs ? hm(w.atMs, d.tz) : "-", w.role || "participant", w.verified ? "phones" : "-", w.given ? w.given : "not yet"]));
  }
  { // the ranking: 1st, 2nd, 3rd ... and the top 10 (prize order, then call number); every prize line has exactly one winner
    const base = (l: string) => l.replace(/^\d+(st|nd|rd|th) /, "");
    const flat = d.prizes.flatMap((p) => p.winners.map((w) => ({ p, w })));
    if (flat.length) {
      pdf.h2("Ranking: top winners");
      const rows = flat.slice(0, 10).map((x, i) => { const tied = flat.some((y) => y !== x && base(y.p.label) === base(x.p.label) && y.w.callNo !== null && y.w.callNo === x.w.callNo); return [String(i + 1), x.p.label, x.w.seat === null ? "-" : String(x.w.seat), x.w.callNo === null ? "-" : String(x.w.callNo), tied ? "same number as another card; order set by a fixed public rule" : ""]; });
      pdf.table([{ head: "Rank", width: 5, align: "r" }, { head: "Prize", width: 17 }, { head: "Card", width: 5, align: "r" }, { head: "At call", width: 7, align: "r" }, { head: "How decided", width: 64 }], rows);
    }
  }
  for (const l of d.lucky) {
    pdf.h2(`Lucky draw  -  ${l.title}`);
    pdf.table([{ head: "Card", width: 5, align: "r" }], l.winners.map((w) => [w.seat === null ? "-" : String(w.seat)]));
  }
  pdf.para("The software, not any person, decides the winners. Numbers are drawn using public random numbers. When a player presses Claim, the server checks the claim against the numbers called and settles ties by a fixed public rule. The Organizer, a Host, a Co-host, the AI assistant and the service cannot choose, change or remove a winner, a number or a card. The system makes cheating very hard, not impossible.", { size: 8.5 });

  // ---- 3b the game log and the claims on record (card numbers only)
  if (d.log) {
    const log = d.log;
    const won = d.prizes.flatMap((p) => p.winners.map((w) => ({ p, w })));
    const onRecord = log.claims.length + log.claimsMore;
    pdf.h1("3b. At a glance, every claim, and what happened");
    pdf.table([{ head: "Item", width: 32 }, { head: "Detail", width: 78 }], [
      ["Game started", d.noNumberCalled ? "No number was called" : istFull(d.firstNumberMs, d.tz)],
      ["Completed", istFull(d.endMs, d.tz)],
      ["Participants", String((d.agg ?? aggOf(d.people)).joined)],
      ["Numbers called in the last round", log.numbersCalled === null ? "not on record" : String(log.numbersCalled)],
      ["Prizes awarded", String(won.length)],
      ["Claims on record", log.claimsKept ? String(onRecord) : "none are stored for a game of this size"],
    ]);
    pdf.h2("Prizes (card numbers only)");
    pdf.table([{ head: "Prize", width: 34 }, { head: "Card", width: 8, align: "r" }, { head: "At call", width: 14, align: "r" }, { head: "Time", width: 20 }],
      won.length ? won.map(({ p, w }) => [`${d.rounds > 1 ? `Round ${p.round}: ` : ""}${p.label}`, w.seat === null ? "-" : String(w.seat), w.callNo === null ? "-" : String(w.callNo), w.atMs ? hm(w.atMs, d.tz) : "-"]) : [["No prize was won.", "", "", ""]]);
    pdf.h2("Every claim on record");
    pdf.para(log.claimsKept
      ? "These are the claims the server stored. A claim that did not match the numbers called, or that was refused, is not stored and is not listed. A claim of a participant whose data was deleted on request is not listed either."
      : "No claim is stored for a game of this size: the winners are worked out from the public numbers.", { size: 9, gap: 4 });
    if (log.claimsKept) {
      const rows = log.claims.map((c) => [hm(c.atMs, d.tz), c.seat === null ? "-" : String(c.seat), `${d.rounds > 1 ? `Round ${c.round}: ` : ""}${c.prize}`, String(c.number), c.won ? "won this prize" : "not on the winners record for this prize"]);
      if (log.claimsMore) rows.push(["", "", `... and ${log.claimsMore} more claims`, "", ""]);
      pdf.table([{ head: "Recorded", width: 11 }, { head: "Card", width: 7, align: "r" }, { head: "Prize", width: 24 }, { head: "At call", width: 9, align: "r" }, { head: "What came of it", width: 49 }], rows.length ? rows : [["No claim.", "", "", "", ""]]);
    }
    pdf.h2("What happened during the game");
    pdf.table([{ head: "Time", width: 12 }, { head: "What", width: 88 }], log.events.length ? log.events.map((e) => [hm(e.atMs, d.tz), e.text]) : [["", "No game log is on record for this game."]]);
  }

  // ---- 4 statistics
  const total = d.prizes.length, won = d.prizes.filter((p) => p.winners.length).length;
  const g: Agg = d.agg ?? aggOf(d.people);
  const rate = g.joinedInTime && g.firstJoinMs ? `${(g.joinedInTime / Math.max(1, (d.firstNumberMs - g.firstJoinMs) / 60000)).toFixed(1)} people per minute` : "-";
  pdf.h1("4. Statistics");
  pdf.table([{ head: "Measure", width: 52 }, { head: "Value", width: 48 }], [
    ["People who took part (joined)", String(g.joined)],
    ["On your invitation list", String(g.onRoster)],
    ["Invited but never joined", String(g.notJoined)],
    ["Joined after the first number (late)", String(g.late)],
    ["Joined through someone's game link", String(g.viaInvite)],
    ["People who invited at least one person", String(g.inviters)],
    ["Most invites by one person", g.topInviter ? `${g.topInviter[1]} (card ${g.topInviter[0]})` : "0"],
    ["Organizer / host / co-host with a card", String(g.roles)],
    ["Prize lines won / not won", `${won} / ${total - won}`],
    ["Total prize wins (no prize is shared)", String(d.prizes.reduce((n, p) => n + p.winners.length, 0))],
    ["Prize wins by organizer / host / co-host", String(d.prizes.reduce((n, p) => n + p.winners.filter((w) => w.role).length, 0))],
    ["Average join rate before the start", rate],
  ]);

  // no section lists the participants one by one (owner rule: no per-participant rows); the invite tree shows card seats only
  if (d.omitPeople) { pdf.h1("5. Who invited whom"); pdf.para(`This game had ${d.totalPeople} people, so the invite tree comes in the following PDFs, in parts of up to 1,500 people each.`, { size: 9.5 }); }
  else treeSection(pdf, d.people);

  pdf.h1("6. When your data is auto-deleted");
  pdf.table([{ head: "Data", width: 62 }, { head: "Auto-deleted by", width: 48 }], [
    ["Participants' names and mobile numbers, cards, game links", istFull(d.personalDeleteAtMs, d.tz)],
    ["Organizer / host / co-host details and the winners record", `00:00 hours IST, ${istDate(d.fullDeleteAtMs)}`],
  ]);
  pdf.para("You can ask for everything to be deleted sooner: press 'Delete' in your console, ask your AI assistant to request it (you confirm in your console), or e-mail from your registered address.", { size: 9 });

  pdf.h1("7. The commitment to your data");
  pdf.box("All of it is auto-deleted. Here is exactly what, and when.", [
    `1. Everything about the people in this game (every name, mobile number, card, join record and invite record) is auto-deleted from the system within 24 hours of the game ending, and no later than ${istFull(d.personalDeleteAtMs, d.tz)}. Details of winners are the exception: they are kept 365 days. After that none of it is held.`,
    "2. Only these are kept, for 365 days: the details of the organizer, host and co-hosts (name, e-mail address and mobile number), the winners record (which prize, which round, at what time, which card number), and the name (and mobile number, if given) each winner confirmed for the prize hand-over. The winners record itself has no names and no mobile numbers.",
    `3. At 00:00 hours IST on ${istDate(d.fullDeleteAtMs)}, the end of the 365th day, everything else is auto-deleted too. Billing data is kept for audit and tax reasons.`,
    "4. Names and mobile numbers are stored encrypted while they are held.",
  ]);
  pdf.box("The laws followed", [
    "Corporate Bingo is built to follow India's Digital Personal Data Protection Act, 2023 (DPDP Act), the European Union's General Data Protection Regulation (GDPR) and the United Kingdom's equivalent, and the privacy laws of the United States, including state laws such as the California Consumer Privacy Act (CCPA / CPRA).",
    "In practice this means: only the data needed to run your game is collected; it is used only for that purpose; it is protected with encryption; it is kept for the shortest time possible, and you are told exactly how long; it is never sold or used for advertising; and the people who took part, and you, can ask to see, correct or delete their data at any time.",
    "You are the organizer of your game and decide who takes part; the data is processed on your behalf. To exercise any right, or to ask anything, reply to the e-mail this report came with.",
  ], [0.93, 0.96, 1], NAVY);
  pdf.para(`Sent on ${istFull(d.sentAtMs, d.tz)} to ${d.organizerEmail}.`, { size: 8.5, color: [0.4, 0.43, 0.48] });
  pdf.para(`${BRAND.name}  |  Questions? Write to ${BRAND.support}  |  Rules, privacy and disclaimer: ${BRAND.defaultOrigin}${BRAND.legalPath}`, { size: 8.5, color: [0.4, 0.43, 0.48] });
  return pdf.build();
}

const aggOf = (people: ReportPerson[]): Agg => {
  const g = emptyAgg(), inv = new Map<number, number>();
  for (const p of people) {
    if (p.joined) { g.joined++; if (p.late) g.late++; else { g.joinedInTime++; if (p.joinedMs && (g.firstJoinMs === null || p.joinedMs < g.firstJoinMs)) g.firstJoinMs = p.joinedMs; } }
    if (p.onRoster) g.onRoster++; if (p.onRoster && !p.joined) g.notJoined++;
    if (p.invitedBy) { g.viaInvite++; inv.set(p.invitedBy, (inv.get(p.invitedBy) ?? 0) + 1); }
    if (p.role) g.roles++;
  }
  g.inviters = inv.size; const top = [...inv.entries()].sort((a, b) => b[1] - a[1])[0]; g.topInviter = top ? [top[0], top[1]] : null;
  return g;
};
export { aggOf };

/** The who-invited-whom lines: grouped by the list people came from (Organizer, Host, Co-host), guests under their own inviter, and who admitted whom. A person is shown by card seat only, never by name or mobile number. */
export function treeLines(people: ReportPerson[]): string[] {
  const bySeat = new Map<number, ReportPerson>(); for (const p of people) if (p.seat !== null) bySeat.set(p.seat, p);
  const kids = new Map<number | null, ReportPerson[]>();
  for (const p of people) { const k = p.invitedBy && bySeat.has(p.invitedBy) ? p.invitedBy : null; (kids.get(k) ?? kids.set(k, []).get(k)!).push(p); }
  const lines: string[] = []; const seen = new Set<number>();
  const walk = (k: number | null, depth: number) => { for (const c of kids.get(k) ?? []) { if (lines.length >= 4000) return; if (c.seat !== null) { if (seen.has(c.seat)) continue; seen.add(c.seat); } lines.push(`${"    ".repeat(Math.min(depth, 12))}${depth ? "+- " : ""}card ${c.seat ?? "-"}${c.role ? "  [" + c.role + "]" : ""}${c.admittedBy ? "  (admitted by " + c.admittedBy + ")" : ""}${c.removed ? "  (removed)" : ""}${c.invitedBy && !bySeat.has(c.invitedBy) ? `  (invited by card ${c.invitedBy}, listed in another part)` : ""}`); if (c.seat !== null) walk(c.seat, depth + 1); } };
  // roots are grouped under the list they came from, so the tree reads Organizer -> Host -> Co-host -> guest -> guest's guest
  const order = ["Organizer", ...[...new Set(people.map((p) => p.via).filter((v): v is string => !!v && v !== "Organizer" && v.startsWith("Host")))].sort(), ...[...new Set(people.map((p) => p.via).filter((v): v is string => !!v && v.startsWith("Co-host")))].sort()];
  const roots = kids.get(null) ?? [];
  if (roots.some((p) => p.via)) {
    const rest = new Map<string, ReportPerson[]>(); for (const p of roots) { const k = p.via ?? "Organizer"; (rest.get(k) ?? rest.set(k, []).get(k)!).push(p); }
    for (const grp of [...order, ...[...rest.keys()].filter((k) => !order.includes(k))]) { const g = rest.get(grp); if (!g) continue; lines.push(`[${grp}]`); kids.set(null, g); walk(null, 1); }
  } else walk(null, 0);
  return lines;
}
function treeSection(pdf: PdfDoc, people: ReportPerson[]) {
  pdf.h1("5. Who invited whom");
  pdf.para("Each person's share link records who sent it. People at the left edge came through the organizer's own link or list.", { size: 9, gap: 4 });
  const lines = treeLines(people);
  if (!lines.length) pdf.para("Nobody shared a game link in this game.", { size: 9 });
  else { for (const l of lines) pdf.pre(l); if (lines.length >= 4000) pdf.para("(The list is cut at 4,000 lines.)", { size: 8.5 }); }
}
/** One of the extra PDFs of a big game: the invite tree for up to 1,500 people (no list of participants: owner rule, no per-participant rows). */
export function layoutPeoplePart(d: ReportData, people: ReportPerson[], k: number, n: number): Uint8Array {
  const pdf = new PdfDoc();
  pdf.footer = `Corporate Bingo  |  Game ${d.engagementId}  |  people part ${k} of ${n}  |  sent ${istFull(d.sentAtMs, d.tz)}`;
  pdf.rect(0, pdf.H, pdf.W, 70, NAVY); pdf.rect(0, pdf.H - 70, pdf.W, 3, GOLD);
  pdf.y = pdf.H - 26;
  pdf.para("Corporate Bingo", { font: "F2", size: 11, color: GOLD, gap: 2 });
  pdf.para(`People, part ${k} of ${n}  |  Game ${d.engagementId}`, { font: "F2", size: 16, color: WHITE });
  pdf.y = pdf.H - 70 - 14;
  pdf.box("Sent to you", [`E-mail address: ${d.organizerEmail}`, `Sent on: ${istFull(d.sentAtMs, d.tz)}  (${utcFull(d.sentAtMs)})`, `All data about the people is auto-deleted from the system by ${istFull(d.personalDeleteAtMs, d.tz)} and is not in these PDFs. Details of winners are the exception: they are kept 365 days. Keep these PDFs safe: they cannot be made again after the link closes.`], [0.93, 0.96, 1], NAVY);
  treeSection(pdf, people);
  return pdf.build();
}
