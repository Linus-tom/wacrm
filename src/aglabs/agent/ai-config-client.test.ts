import { afterEach, describe, expect, it, vi } from "vitest";
import { saveAiConfig } from "./ai-config-client";

afterEach(() => vi.unstubAllGlobals());

describe("AI connection settings", () => {
  it("keeps a new connection's automatic replies off", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await saveAiConfig({ configured: false }, { provider: "openai", model: "test-model", api_key: "not-a-real-key" });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ is_active: true, auto_reply_enabled: false });
  });

  it("preserves an existing inactive configuration when replacing the credential", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await saveAiConfig({
      configured: true, provider: "openai", model: "test-model", is_active: false, auto_reply_enabled: true,
      system_prompt: "Atenda em português.",
    }, { api_key: "not-a-real-key" });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      is_active: false, auto_reply_enabled: true, system_prompt: "Atenda em português.",
    });
  });
});
