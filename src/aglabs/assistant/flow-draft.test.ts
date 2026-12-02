import { describe, expect, it } from "vitest";
import { buildFlowDraft } from "./flow-draft";

const menu = {
  name: " Primeira conversa ",
  greeting: "Como podemos ajudar?",
  options: [
    { label: "Horário", reply: "Abrimos às 9h.", destination: "end" },
    { label: "Atendente", reply: "Vou chamar nossa equipe.", destination: "handoff" },
  ],
};

describe("Tom's workflow draft", () => {
  it("builds a manual, inactive menu with two valid paths and no target assignment", () => {
    const draft = buildFlowDraft(menu);
    expect(draft?.flow).toEqual({
      name: "Primeira conversa", status: "draft", trigger_type: "manual", trigger_config: {}, entry_node_id: "start",
    });
    expect(draft?.nodes[1]).toMatchObject({
      node_type: "send_buttons", config: { buttons: [
        { reply_id: "option_1", title: "Horário", next_node_key: "option_1" },
        { reply_id: "option_2", title: "Atendente", next_node_key: "option_2" },
      ] },
    });
    expect(draft?.nodes[3]).toEqual({ node_key: "option_1_done", node_type: "end", config: {} });
    expect(draft?.nodes[5]).toEqual({ node_key: "option_2_done", node_type: "handoff", config: {} });
  });

  it("does not import a graph, a target, or activation settings from the proposal", () => {
    const draft = buildFlowDraft({
      ...menu, status: "active", trigger_type: "keyword", entry_node_id: "unsafe",
      nodes: [{ node_type: "send_media" }],
      options: [{ ...menu.options[1], assign_to: "other-user", next_node_key: "unsafe" }],
    });
    expect(draft?.flow).toMatchObject({ status: "draft", trigger_type: "manual", entry_node_id: "start" });
    expect(draft?.nodes.map(({ node_type }) => node_type)).toEqual(["start", "send_buttons", "send_message", "handoff"]);
    expect(draft?.nodes[3].config).toEqual({});
  });

  it.each([
    null,
    { ...menu, name: "   " },
    { ...menu, greeting: "a".repeat(1025) },
    { ...menu, options: [] },
    { ...menu, options: [...menu.options, ...menu.options] },
    { ...menu, options: [null] },
    { ...menu, options: [{ ...menu.options[0], label: "a".repeat(21) }] },
    { ...menu, options: [{ ...menu.options[0], reply: "" }] },
    { ...menu, options: [{ ...menu.options[0], destination: "api_call" }] },
    { ...menu, options: [menu.options[0], { ...menu.options[1], label: " HORÁRIO " }] },
  ])("rejects invalid proposals: %j", (input) => {
    expect(buildFlowDraft(input)).toBeNull();
  });
});
