import { beforeEach, describe, expect, it, vi } from "vitest";

const getOrdersAccess = vi.fn();
vi.mock("@/aglabs/orders/access", () => ({ getOrdersAccess: () => getOrdersAccess() }));

import { GET } from "./route";

describe("GET /api/aglabs/orders/access", () => {
  beforeEach(() => getOrdersAccess.mockReset());

  it.each([
    [{ status: "allowed", account: {} }, true],
    [{ status: "unavailable" }, false],
    [{ status: "signed-out" }, false],
  ])("returns only whether the tab is visible (%o)", async (access, enabled) => {
    getOrdersAccess.mockResolvedValue(access);
    const res = await GET();
    expect(await res.json()).toEqual({ enabled });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

});
