import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getOrdersAccess } from "./access";
import { getCurrentAccount, ForbiddenError, UnauthorizedError, type AccountContext } from "@/lib/auth/account";
import { hasAccountModule } from "@/aglabs/modules/account-modules";

vi.mock("@/lib/auth/account", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth/account")>(), getCurrentAccount: vi.fn(),
}));
vi.mock("@/aglabs/modules/account-modules", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/aglabs/modules/account-modules")>(), hasAccountModule: vi.fn(),
}));
const account = { accountId: "test-account", role: "agent" } as AccountContext;

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TOMCRM_ORDERS_ENABLED", "1");
  vi.mocked(getCurrentAccount).mockResolvedValue(account);
  vi.mocked(hasAccountModule).mockResolvedValue(true);
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("orders access", () => {
  it.each([undefined, "0", "true"])("does not touch account auth while flag is %s", async (flag) => {
    vi.stubEnv("TOMCRM_ORDERS_ENABLED", flag);
    expect(await getOrdersAccess()).toEqual({ status: "unavailable" });
    expect(getCurrentAccount).not.toHaveBeenCalled();
  });
  it("requires a current account and its explicit grant even in a production build", async () => {
    expect(await getOrdersAccess()).toEqual({ status: "allowed", account });
    expect(hasAccountModule).toHaveBeenCalledWith(account, "orders");
    vi.mocked(hasAccountModule).mockResolvedValueOnce(false);
    expect(await getOrdersAccess()).toEqual({ status: "unavailable" });
  });
  it("distinguishes a missing session from a missing account", async () => {
    vi.mocked(getCurrentAccount).mockRejectedValueOnce(new UnauthorizedError());
    expect(await getOrdersAccess()).toEqual({ status: "signed-out" });
    vi.mocked(getCurrentAccount).mockRejectedValueOnce(new ForbiddenError("profile not found"));
    expect(await getOrdersAccess()).toEqual({ status: "unavailable" });
    expect(hasAccountModule).not.toHaveBeenCalled();
  });
});
