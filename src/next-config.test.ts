import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import nextConfig from "../next.config";

async function headerFor(pathname: string, key = "cache-control") {
  const rules = (await nextConfig.headers?.()) ?? [];
  const values = rules
    .filter((rule) => getPathMatch(rule.source, { strict: true })(pathname))
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key.toLowerCase() === key)
    .map((header) => header.value);
  return values.at(-1);
}

describe("next.config Cache-Control", () => {
  it.each(["/", "/login", "/signup", "/dashboard", "/inbox/123", "/settings/team", "/join/abc", "/pedidos", "/pedidos/test-id"])(
    "keeps %s out of shared caches",
    async (pathname) => {
      const value = await headerFor(pathname);
      expect(value).toBe("private, no-store");
      expect(value).not.toMatch(/public|s-maxage|stale-while-revalidate/);
    },
  );

  it("sends no-store on API routes", async () => {
    expect(await headerFor("/api/whatsapp/templates")).toBe("no-store");
  });

  it.each(["/_next/static/chunks/app.js", "/_next/image"])(
    "leaves %s to Next's own caching",
    async (pathname) => {
      expect(await headerFor(pathname)).toBeUndefined();
    },
  );
});


it.each(["/pedidos", "/pedidos/test-id", "/api/aglabs/pedidos-piloto/preview/index.html"])(
  "keeps DENY framing on %s",
  async (path) => {
    expect(await headerFor(path, "x-frame-options")).toBe("DENY");
  },
);
