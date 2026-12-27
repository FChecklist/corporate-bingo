// One definition of how Corporate Bingo presents itself in every e-mail: the same header (logo mark + wordmark) and the same footer (name, support address, legal link).
// Every e-mail the service sends goes through sendMail / sendReportMail (pay.ts), which adds this footer and wraps plain mails in this header, so a mail without the brand cannot go out.
// The name is always exactly "Corporate Bingo". The palette is the Corporate Games one (studio blue, marigold, warm white), the same as the website.

/** The version of the Terms in force (the date at the top of /terms.html). Stored with the organizer when they continue. */
export const TERMS_VERSION = "2026-12-27";
/** Earlier Terms versions still honoured for consents already given (2026-11-01: before the refund clause became Moneypenny Credits). */
export const PREVIOUS_TERMS_VERSIONS: readonly string[] = ["2026-11-01", "2026-12-05", "2026-12-12"]; // 2026-12-05: the Terms of 1.8.9 (Housie 2.3 cancel sentence already in force); consents already given stay valid

export const BRAND = {
  name: "Corporate Bingo",
  tagline: "Online games for company events",
  tag: "Bingo", // the product tag at the start of every subject sent to people
  support: "hello@corporatetambola.com", // the contact address the site's legal page publishes
  legalPath: "/legal.html",
  defaultOrigin: "https://bingo.corporatetambola.com",
  wine: "#0B3D91", gold: "#FFC93C", gold2: "#FFE08A", ivory: "#FFFAF2", line: "#EFDDBE", // the Corporate Games colours (studio blue, marigold, warm white)
} as const;

/** "[Tambola] " at the start of every subject (once). */
export const mailTag = `[${BRAND.tag}] `;
export const tagSubject = (s: string) => (s.startsWith(mailTag) ? s : mailTag + s);

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const base = (origin?: string) => (origin || BRAND.defaultOrigin).replace(/\/+$/, "");

/** Plain-text footer, identical in every e-mail. */
export const footerText = (origin?: string) => `--\n${BRAND.name}\nQuestions? Write to ${BRAND.support}\nRules, privacy and disclaimer: ${base(origin)}${BRAND.legalPath}`;
/** True when a text already ends with the brand footer. */
export const hasFooter = (text: string) => text.includes(`Write to ${BRAND.support}`) && text.includes(BRAND.legalPath);
export const withFooter = (text: string, origin?: string) => (hasFooter(text) ? text : `${text.replace(/\s+$/, "")}\n\n${footerText(origin)}\n`);

/** The header row of every HTML e-mail: the logo mark and the wordmark. `data-brand` lets tests find it. */
export function headerHtml(origin?: string): string {
  const o = base(origin);
  return `<tr data-brand="header"><td style="background:${BRAND.wine};border-radius:10px 10px 0 0;padding:14px 22px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle" style="padding-right:10px;"><img src="${o}/icon-192.png" width="34" height="34" alt="" style="display:block;border-radius:9px;"></td><td valign="middle" style="font-family:Georgia,'Times New Roman',serif;color:#ffffff;"><span style="display:block;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#E3ECFF;line-height:1.2;">Corporate</span><span style="display:block;font-size:22px;font-weight:700;line-height:1.1;">Bingo</span></td></tr></table></td></tr>`;
}
/** The footer row of every HTML e-mail: name, support address, legal link. */
export function footerHtml(origin?: string): string {
  const o = base(origin);
  return `<tr data-brand="footer"><td style="border-top:1px solid ${BRAND.line};background:${BRAND.ivory};border-radius:0 0 10px 10px;padding:14px 22px;font-size:12px;line-height:1.6;color:#5C6F6D;"><b style="color:${BRAND.wine};">${BRAND.name}</b> &middot; ${BRAND.tagline}<br>Questions? Write to <a href="mailto:${BRAND.support}?subject=${encodeURIComponent(mailTag)}" style="color:${BRAND.wine};">${BRAND.support}</a><br><a href="${o}${BRAND.legalPath}" style="color:${BRAND.wine};">Rules, privacy and disclaimer</a></td></tr>`;
}

/** Owner ruling (2 Dec 2026): the mark is the Devanagari १३९ on every product, web page and e-mail, a static symbol. It is never in a dictionary or translation file and never in Latin digits; translate="no" and class="notranslate" keep any translator or language switch from touching it. Inline styles, because mail apps ignore style sheets. */
export const MAIL_MARK = '<div class="notranslate" lang="hi" translate="no" aria-hidden="true" data-mark="deva" style="margin:0;padding:2px 0 0;text-align:center;line-height:1;font-size:6px;font-weight:700;color:#0B2A6B;font-family:\'Noto Sans Devanagari\',Mangal,Arial,sans-serif;"><span style="border-bottom:.5px solid #7A1010;padding-bottom:.5px;">१३९</span></div>';

/** The same mark as the first line of the plain-text part of every e-mail (owner order: html and text). Idempotent. */
export const MAIL_MARK_TEXT = "१३९";
export const withMarkText = (text: string) => (text.startsWith(MAIL_MARK_TEXT) ? text : `${MAIL_MARK_TEXT}

${text}`);

/** The full HTML page around some rows. */
export function pageHtml(title: string, rows: string, origin?: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#F3EEE3;font-family:Arial,Helvetica,sans-serif;color:#1c2433;">${MAIL_MARK}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3EEE3;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;border:1px solid ${BRAND.line};">
${headerHtml(origin)}
${rows}
${footerHtml(origin)}
</table></td></tr></table></body></html>`;
}

/** A plain-text mail (reminders, "could not begin", invoice, report...) as branded HTML: paragraphs, web addresses made clickable. Never used for a mail that carries an AI link. */
export function plainToHtml(title: string, text: string, origin?: string): string {
  const link = (s: string) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:${BRAND.wine};font-weight:700;">${u}</a>`);
  const body = text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;">${link(p).replace(/\n/g, "<br>")}</p>`).join("");
  return pageHtml(title, `<tr><td style="padding:22px 22px 8px;">${body}</td></tr>`, origin);
}
