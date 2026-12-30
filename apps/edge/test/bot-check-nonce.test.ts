// Live check 30 Dec 2026: the Cloudflare bot-check script must not be blocked by the page policy.
import { expect, test } from "bun:test";
import { withBotCheckNonce } from "../../../pages/functions/_middleware";
const page = () => new Response("<p>x</p>", { headers: { "content-type": "text/html", "Content-Security-Policy": "default-src 'self'; script-src 'self'", ETag: "a" } });
test("every page gets a fresh nonce in the policy", () => {
  const a = withBotCheckNonce(new Request("https://example.test/"), page()).headers, b = withBotCheckNonce(new Request("https://example.test/"), page()).headers;
  expect(a.get("Content-Security-Policy")).toMatch(/script-src 'nonce-[0-9a-f]{32}' 'self'/);
  expect(a.get("Content-Security-Policy")).not.toBe(b.get("Content-Security-Policy"));
  expect(a.get("ETag")).toBeNull();
});
