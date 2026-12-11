// AG LABS: change the stage and details of a native order (migration 9038).
// Imported orders (origin "external") stay read-only.
import { toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/flows/admin-client";
import { boundedJson, json, uuid } from "@/aglabs/agenda/http";
import { requireOrders } from "@/aglabs/orders/access";
import { OrderInputError, parseFields, parseStatus, updateOrder } from "@/aglabs/orders/write";

export const dynamic = "force-dynamic";

const outcome = {
  not_found: [404, "Pedido não encontrado."],
  stale: [409, "Este pedido foi alterado por outra pessoa. Recarregue e tente de novo."],
  external: [409, "Este pedido vem de outro sistema e só pode ser alterado lá."],
} as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const account = await requireOrders();
    if (!account) return json({ error: "Pedidos não habilitado." }, 404);
    const { id } = await params;
    if (!uuid.test(id)) return json({ error: "Pedido não encontrado." }, 404);
    let input: Record<string, unknown>;
    try {
      input = (await boundedJson(req, 8192)) as Record<string, unknown>;
    } catch {
      return json({ error: "Dados inválidos." }, 400);
    }
    if (!input || typeof input !== "object") return json({ error: "Dados inválidos." }, 400);
    const revision = input.revision;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1)
      return json({ error: "Recarregue o pedido e tente de novo." }, 409);

    const result = await updateOrder(supabaseAdmin(), {
      accountId: account.accountId,
      orderId: id,
      expectedRevision: revision,
      status: parseStatus(input.status),
      fields: parseFields(input),
    });
    if (result !== "updated") {
      const [status, error] = outcome[result];
      return json({ error }, status);
    }
    return json({ ok: true });
  } catch (err) {
    if (err instanceof OrderInputError) return json({ error: err.message }, 400);
    return toErrorResponse(err);
  }
}
