import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountContext } from "@/lib/auth/account";
import { canReadOrders } from "./access";
import { answerOrderQuestion, parseOrderQuestion } from "./tom";
import { findOrder, listOrders, type OrderSnapshot } from "./store";

vi.mock("./access", () => ({ canReadOrders: vi.fn() }));
vi.mock("./store", () => ({ findOrder: vi.fn(), listOrders: vi.fn() }));
const ctx = { accountId: "company-a", role: "agent" } as AccountContext;
const order = { reference: "SYN-123", status: "em_producao", customer_name: "not needed", summary: "not needed either" } as OrderSnapshot;
const conv = "01000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(canReadOrders).mockResolvedValue(true);
  vi.mocked(listOrders).mockResolvedValue({ ok: true, rows: [order], next: undefined });
  vi.mocked(findOrder).mockResolvedValue({ ok: true, row: order });
});

describe("Tom reads Pedidos", () => {
  it.each([
    ["Quais pedidos estão em preparação?", { kind: "list", status: "em_producao" }],
    ["Pedidos em entrega", { kind: "list", status: "saiu_para_entrega" }],
    ["pedidos prontos", { kind: "list", status: "pronto" }],
    ["Qual é o status do pedido #syn-123?", { kind: "reference", reference: "SYN-123" }],
    ["/pedido ABC", { kind: "reference", reference: "ABC" }],
    ["pedidos desta conversa", { kind: "conversation" }],
    ["histórico de pedidos de hoje", { kind: "history" }],
    ["pedidos abertos", { kind: "list" }],
  ])("understands %s without a generative call", (query, question) => expect(parseOrderQuestion(query)).toEqual(question));

  it.each(["cancele o pedido SYN-123", "envie os pedidos para o cliente", "pedido recebido", "fulano pedido 123", "qual foi o último pedido do cliente?"])(
    "does not route %s to the reader", (query) => expect(parseOrderQuestion(query)).toBeNull(),
  );

  it("never queries for a caller without read access", async () => {
    vi.mocked(canReadOrders).mockResolvedValue(false);
    expect(await answerOrderQuestion(ctx, { kind: "reference", reference: "SYN-123" }, null)).toContain("não está disponível");
    expect(findOrder).not.toHaveBeenCalled();
    expect(listOrders).not.toHaveBeenCalled();
  });
  it("uses the explicit reference and the current caller; does not reveal the source summary or client name", async () => {
    expect(await answerOrderQuestion(ctx, { kind: "reference", reference: "SYN-123" }, conv)).toBe("Pedido SYN-123: Em produção.");
    expect(findOrder).toHaveBeenCalledWith(ctx, "reference", "SYN-123");
  });
  it("requires a focused conversation for a contextual question", async () => {
    expect(await answerOrderQuestion(ctx, { kind: "conversation" }, null)).toContain("Abra a conversa");
    expect(listOrders).not.toHaveBeenCalled();
    await answerOrderQuestion(ctx, { kind: "conversation" }, conv);
    expect(listOrders).toHaveBeenCalledWith(ctx, { kind: "conversation", conversationId: conv }, undefined, 10);
  });
  it("shows partial lists without pretending they are complete", async () => {
    vi.mocked(listOrders).mockResolvedValue({ ok: true, rows: [order], next: "next-page" });
    const text = await answerOrderQuestion(ctx, { kind: "list" }, null);
    expect(text).toContain("SYN-123: Em produção");
    expect(text).toContain("mais resultados");
    expect(text).not.toContain("not needed");
  });
});
