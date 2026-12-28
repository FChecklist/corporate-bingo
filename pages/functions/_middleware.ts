// Cloudflare Pages middleware: (1) the old *.pages.dev address redirects page requests (301) to the real address; /api/* keeps working as before.
// (2) Payment and sign-in live in the console and at home: with PAY_VIA_CONSOLE=1 the old pay pages answer a redirect to the console, and with LOGIN_VIA_CONSOLE=1 the old sign-in page answers a redirect to home. Both flags are off until they are switched on.
// (3) 1.8.4: every HTML page gets the cb-ipcur cookie (INR for India or an unknown country, USD elsewhere), the starting currency of the price pages (apps/edge/src/ip-currency.ts).
import { domainRedirect } from "../../apps/edge/src/domain-redirect";
import { BRAND } from "../../apps/edge/src/brand";
import { withSearchHeaders } from "../../apps/edge/src/search-visibility";
import { legacyPayGate, loginGate, oldPayLinkRedirect } from "../../apps/edge/src/console-pay";
import { withIpCurrency } from "../../apps/edge/src/ip-currency";

const handle = async (ctx: { request: Request; env: any; next: () => Promise<Response> }) => {
  const early = domainRedirect(ctx.request, ctx.env.PUBLIC_ORIGIN || BRAND.defaultOrigin) ?? ((ctx.request.method === "GET" || ctx.request.method === "HEAD") && !new URL(ctx.request.url).pathname.startsWith("/api/") ? (await oldPayLinkRedirect(ctx.request, ctx.env)) ?? legacyPayGate(ctx.request, ctx.env) ?? loginGate(ctx.request, ctx.env) : null);
  if (early) return early;
  const res = await ctx.next();
  return ctx.request.method === "GET" && !new URL(ctx.request.url).pathname.startsWith("/api/") ? withIpCurrency(ctx.request, res) : res;
};

// 28 Dec 2026 (REG-S1389): every answer leaves here hidden from search engines unless it is one of the named public pages.
export const onRequest = async (ctx: { request: Request; env: any; next: () => Promise<Response> }) =>
  withSearchHeaders(ctx.request, await handle(ctx), ctx.env.PUBLIC_ORIGIN || BRAND.defaultOrigin);
