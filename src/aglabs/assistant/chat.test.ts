import { describe, expect, it } from "vitest";
import { restoreMessages } from "./chat";

describe("restoreMessages", () => {
  it("ignores anything that is not a list", () => {
    expect(restoreMessages(null)).toEqual([]);
    expect(restoreMessages({ version: 2, messages: [] })).toEqual([]);
    expect(restoreMessages("oi")).toEqual([]);
  });

  it("drops malformed messages and actions", () => {
    const out = restoreMessages([
      null,
      { id: 1, role: "user", content: "x" },
      { id: "a", role: "system", content: "x" },
      { id: "b", role: "user", content: "Oi" },
      {
        id: "c",
        role: "assistant",
        content: "Preparei",
        actions: [{ action: { kind: "delete" } }, { action: { kind: "quick_reply", title: "T", text: "x" }, status: "weird" }],
      },
    ]);
    expect(out.map((m) => m.id)).toEqual(["b", "c"]);
    expect(out[1].actions).toHaveLength(1);
    expect(out[1].actions?.[0].status).toBe("pending");
  });

  it("turns a card left running by a closed tab back into pending", () => {
    const out = restoreMessages([
      {
        id: "c",
        role: "assistant",
        content: "",
        actions: [{ action: { kind: "automation" }, status: "running", proposedAt: "2026-12-01T10:00:00Z" }],
      },
    ]);
    expect(out[0].actions?.[0]).toMatchObject({ status: "pending", proposedAt: "2026-12-01T10:00:00Z" });
  });
});
