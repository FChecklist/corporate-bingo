// 1.8.4 (owner rule, 6 Dec 2026): India pays in rupees and the rest of the world in US$, picked by the visitor's IP.
// The Pages middleware asks Cloudflare for the country (request.cf.country, else the CF-IPCountry header; see payfirst.ts
// visitorCountry) and gives every page a small cookie, cb-ipcur=INR|USD, that common.js reads. IN -> INR, any other
// country -> USD, unknown (no header, "XX", Tor "T1") -> INR. It is only the starting currency: the host's own choice
// (localStorage cb-cur, the INR/US$ switch) always wins. The cookie holds no personal data and is not sent anywhere else.
import { visitorCountry, currencyForCountry } from "./payfirst";

export const IP_CUR_COOKIE = "cb-ipcur";

/** The currency the IP picks: IN -> INR, any other known country -> USD, unknown -> INR. */
export function ipCurrency(req: Request): "INR" | "USD" {
  const c = visitorCountry(req);
  return c ? currencyForCountry(c) : "INR";
}

/** Adds the cb-ipcur cookie to an HTML page answer; anything else is returned untouched. */
export function withIpCurrency(req: Request, res: Response): Response {
  const type = res.headers.get("content-type") || "";
  if (!/text\/html/i.test(type)) return res;
  const out = new Response(res.body, res);
  out.headers.append("set-cookie", `${IP_CUR_COOKIE}=${ipCurrency(req)}; Path=/; Max-Age=86400; SameSite=Lax; Secure`);
  return out;
}
