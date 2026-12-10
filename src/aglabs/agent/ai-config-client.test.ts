import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_DISCONNECTED_EVENT, disconnectAiConfig, isConnected, saveAiConfig } from "./ai-config-client";

import { fetchAiAccountStatus, invalidateAiAccountStatus } from "@/lib/ai/account-status-cache";

afterEach(() => {
  invalidateAiAccountStatus();
  vi.unstubAllGlobals();
});

describe("AI connection settings", () => {
  it("clears cached auto-reply status and announces a successful disconnection", async () => {
    const window = new EventTarget();
    const onDisconnect = vi.fn();
    window.addEventListener(AI_DISCONNECTED_EVENT, onDisconnect);
    vi.stubGlobal("window", window);
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ configured: true, is_active: true, auto_reply_enabled: true }))
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({ configured: false }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchAiAccountStatus("acct")).toEqual({ autoReplyOn: true });
    await disconnectAiConfig("acct");
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/ai/config", { method: "DELETE" });
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(await fetchAiAccountStatus("acct")).toEqual({ autoReplyOn: false });
  });

  it("leaves the connection status alone when deletion fails", async () => {
    const window = new EventTarget();
    const onDisconnect = vi.fn();
    window.addEventListener(AI_DISCONNECTED_EVENT, onDisconnect);
    vi.stubGlobal("window", window);
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: "Proibido" }, { status: 403 })));
    await expect(disconnectAiConfig("acct")).rejects.toThrow("Proibido");
    expect(onDisconnect).not.toHaveBeenCalled();
  });

  it("does not consider an unreadable credential connected", () => {
    expect(isConnected({ configured: true, has_key: true, key_unreadable: true })).toBe(false);
    expect(isConnected({ configured: true, has_key: true, key_unreadable: false })).toBe(true);
  });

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
