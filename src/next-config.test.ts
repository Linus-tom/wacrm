import { afterEach, describe, expect, it, vi } from "vitest";
import { PEDIDOS_PILOTO_ASSETS } from "./aglabs/pedidos-piloto/paths";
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
  it.each(["/", "/login", "/signup", "/dashboard", "/inbox/123", "/settings/team", "/join/abc"])(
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


describe("next.config — Pedidos frame policy", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["index.html", "pedido.html"])("lets CRM frame %s from the same origin in development", async (file) => {
    vi.stubEnv("NODE_ENV", "development");
    const path = `${PEDIDOS_PILOTO_ASSETS}/${file}`;
    expect(await headerFor(path, "x-frame-options")).toBe("SAMEORIGIN");
    expect(await headerFor(path, "content-security-policy-report-only")).toBe("frame-ancestors 'self'");
  });

  it.each(["/inbox", "/pedidos-piloto", `${PEDIDOS_PILOTO_ASSETS}/fixture.js`, `${PEDIDOS_PILOTO_ASSETS}/indexXhtml`])("keeps DENY on %s in development", async (path) => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await headerFor(path, "x-frame-options")).toBe("DENY");
  });

  it("does not override DENY in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await headerFor(`${PEDIDOS_PILOTO_ASSETS}/index.html`, "x-frame-options")).toBe("DENY");
  });
});
