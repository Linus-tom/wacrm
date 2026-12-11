import { describe, expect, it } from "vitest";
import { nextOrderStatus } from "./domain";
import { OrderInputError, parseAmount, parseFields, parseFulfillment } from "./write";

describe("parseAmount", () => {
  it.each([
    ["45", 4500], ["45,9", 4590], ["45,90", 4590], ["1.234,50", 123450], ["R$ 12,00", 1200],
    ["45.90", 4590], ["1.234", 123400], [45.9, 4590], [0, 0], ["", null], [null, null], [undefined, null],
  ])("%s → %s centavos", (input, cents) => {
    expect(parseAmount(input)).toBe(cents);
  });

  it.each([["abc"], ["-5"], [-1], ["12,345"], [Number.NaN], ["9999999999"]])("rejeita %s", (input) => {
    expect(() => parseAmount(input)).toThrow(OrderInputError);
  });
});

describe("parseFields", () => {
  it("exige o resumo e limpa espaços", () => {
    expect(() => parseFields({ summary: "   " })).toThrow("Descreva o pedido.");
    expect(parseFields({ summary: "  2 buquês ", customerName: " Aline ", fulfillment: "entrega", amount: "45,9" }))
      .toEqual({ summary: "2 buquês", customerName: "Aline", fulfillment: "delivery", amountCents: 4590 });
  });

  it("respeita os limites do banco", () => {
    expect(() => parseFields({ summary: "x".repeat(501) })).toThrow(OrderInputError);
    expect(() => parseFields({ summary: "ok", customerName: "x".repeat(121) })).toThrow(OrderInputError);
  });

  it("aceita entrega/retirada em português e em código", () => {
    expect(parseFulfillment("retirada")).toBe("pickup");
    expect(parseFulfillment("delivery")).toBe("delivery");
    expect(parseFulfillment("")).toBeNull();
    expect(() => parseFulfillment("correio")).toThrow(OrderInputError);
  });
});

describe("nextOrderStatus", () => {
  it("segue o fluxo da cozinha/ateliê até a entrega", () => {
    expect(nextOrderStatus("recebido", null)).toBe("confirmado");
    expect(nextOrderStatus("pagamento_pendente", null)).toBe("confirmado");
    expect(nextOrderStatus("confirmado", null)).toBe("em_producao");
    expect(nextOrderStatus("em_producao", null)).toBe("pronto");
    expect(nextOrderStatus("pronto", "delivery")).toBe("saiu_para_entrega");
    expect(nextOrderStatus("pronto", "pickup")).toBe("concluido");
    expect(nextOrderStatus("saiu_para_entrega", "delivery")).toBe("concluido");
    expect(nextOrderStatus("concluido", null)).toBeNull();
    expect(nextOrderStatus("cancelado", null)).toBeNull();
  });
});
