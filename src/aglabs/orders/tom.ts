import type { AccountContext } from "@/lib/auth/account";
import { canReadOrders } from "./access";
import { findOrder, listOrders } from "./store";
import { ORDER_REFERENCE, ORDER_STATUSES, ORDER_UUID, type OrderStatus, type QueueStage } from "./domain";

type OrderQuestion = { kind: "list"; stage?: QueueStage; status?: OrderStatus }
  | { kind: "history" }
  | { kind: "conversation" }
  | { kind: "reference"; reference: string };

/** Recognise only explicit reads. Do not pass IDs through generic contact
 * lookup, infer from past turns, or send order content to an AI provider. */
export function parseOrderQuestion(text: string): OrderQuestion | null {
  const query = text.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[?.!]+$/, "").replace(/\s+/g, " ");
  const byId = /^(?:\/pedido|pedido|status (?:do|de) pedido|(?:qual (?:e )?o )?status do pedido) #?([a-z0-9][a-z0-9_-]{2,63})$/.exec(query);
  const reference = byId?.[1].toUpperCase();
  if (reference && ORDER_REFERENCE.test(reference) && (query.startsWith("/pedido ") || /[0-9_-]/.test(reference))) return { kind: "reference", reference };
  if (/^(?:\/pedidos|pedidos|listar pedidos|quais (?:sao )?os pedidos(?: abertos)?|pedidos abertos)$/.test(query)) return { kind: "list" };
  if (/^(?:pedidos desta conversa|quais (?:sao )?os pedidos desta conversa)$/.test(query)) return { kind: "conversation" };
  if (/^(?:historico de pedidos de hoje|pedidos finalizados hoje)$/.test(query)) return { kind: "history" };
  const stageQuery = /^(?:(?:quais (?:sao )?(?:os )?)?pedidos(?: estao)?) (novos|aceitos|confirmados|em preparacao|em producao|prontos|em entrega)$/.exec(query)?.[1];
  if (stageQuery === "novos") return { kind: "list", stage: "novos" };
  const statuses: Record<string, OrderStatus> = {
    aceitos: "confirmado", confirmados: "confirmado", "em preparacao": "em_producao",
    "em producao": "em_producao", prontos: "pronto", "em entrega": "saiu_para_entrega",
  };
  if (stageQuery && statuses[stageQuery]) return { kind: "list", status: statuses[stageQuery] };
  return null;
}

export async function answerOrderQuestion(account: AccountContext, question: OrderQuestion, focus: string | null) {
  if (!await canReadOrders(account)) return "A consulta ao módulo Pedidos não está disponível para sua conta.";
  if (question.kind === "reference") {
    const result = await findOrder(account, "reference", question.reference);
    if (!result.ok) return "Não consegui consultar os pedidos agora. Tente novamente.";
    if (!result.row) return `Não encontrei o pedido ${question.reference} nesta empresa.`;
    return `Pedido ${result.row.reference}: ${ORDER_STATUSES[result.row.status]}.`;
  }
  if (question.kind === "conversation" && (!focus || !ORDER_UUID.test(focus))) {
    return "Abra a conversa no CRM para consultar os pedidos vinculados a ela.";
  }
  const selection = question.kind === "conversation" && focus ? { kind: "conversation" as const, conversationId: focus }
    : question.kind === "history" ? { kind: "history" as const }
      : { kind: "queue" as const, ...(question.kind === "list" ? { stage: question.stage, status: question.status } : {}) };
  const result = await listOrders(account, selection, undefined, 10);
  if (!result.ok) return "Não consegui consultar os pedidos agora. Tente novamente.";
  if (result.rows.length === 0) return "Não encontrei pedidos para essa consulta nesta empresa.";
  const rows = result.rows.map((row) => `- ${row.reference}: ${ORDER_STATUSES[row.status]}`).join("\n");
  return `Pedidos encontrados:\n${rows}${result.next ? "\nHá mais resultados na aba Pedidos." : ""}`;
}
