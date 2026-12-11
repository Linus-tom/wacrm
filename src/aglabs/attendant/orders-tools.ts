// Pedidos tools for the managed agent (served over MCP by /api/aglabs/mcp).
// Like the Agenda tools, each call is bound to one conversation through its
// signed reference: the agent records and reads orders only for the
// customer it is talking to. New orders start as "Novo" for the team to
// confirm, and the team is notified.
import { ORDER_STATUSES, orderAmount, orderDate, type OrderStatus } from '@/aglabs/orders/domain';
import { createOrder, notifyNewOrder, OrderInputError, parseFields } from '@/aglabs/orders/write';
import { conversation, type Ctx, ToolError } from './agenda-tools';

export async function registerOrder(ctx: Ctx, args: Record<string, unknown>): Promise<string> {
  const conv = await conversation(ctx, args.conversa);
  const isConversation = conv.id !== conv.contactId;
  let fields;
  try {
    fields = parseFields({
      summary: args.itens,
      customerName: args.nome ?? conv.label,
      fulfillment: args.entrega_ou_retirada,
      amount: args.valor,
    });
  } catch (err) {
    if (err instanceof OrderInputError) throw new ToolError(err.message);
    throw err;
  }
  const order = await createOrder(ctx.db, {
    accountId: ctx.attendant.accountId,
    conversationId: isConversation ? conv.id : null,
    contactId: conv.contactId,
    fields,
    byAgent: true,
  });
  try {
    await notifyNewOrder(ctx.db, {
      accountId: ctx.attendant.accountId,
      conversationId: isConversation ? conv.id : null,
      contactId: conv.contactId,
      agentName: ctx.attendant.name,
      reference: order.reference,
      customer: fields.customerName ?? conv.label,
      summary: fields.summary,
    });
  } catch (err) {
    // The order exists; a failed notice must not make the agent register it again.
    console.error('[aglabs orders] new order notice failed:', err);
  }
  return `Pedido ${order.reference} registrado como Novo. A equipe confirma e acompanha pelo painel de Pedidos.`;
}

export async function customerOrders(ctx: Ctx, args: Record<string, unknown>): Promise<string> {
  const conv = await conversation(ctx, args.conversa);
  const { data: convs, error: convError } = await ctx.db
    .from('conversations')
    .select('id')
    .eq('account_id', ctx.attendant.accountId)
    .eq('contact_id', conv.contactId)
    .limit(20);
  if (convError) throw convError;
  // Native orders carry the contact; imported ones only the conversation.
  const ids = (convs ?? []).map((c) => c.id as string);
  const match = [`contact_id.eq.${conv.contactId}`, ...(ids.length ? [`conversation_id.in.(${ids.join(',')})`] : [])];
  const { data, error } = await ctx.db
    .from('aglabs_order_snapshots')
    .select('reference,status,summary,fulfillment,amount_cents,currency,placed_at')
    .eq('account_id', ctx.attendant.accountId)
    .or(match.join(','))
    .order('placed_at', { ascending: false })
    .limit(5);
  if (error) throw error;
  if (!data?.length) return 'Este cliente ainda não tem pedidos.';
  return [
    'Pedidos mais recentes deste cliente:',
    ...data.map((o) => {
      const parts = [
        `${o.reference as string} (${orderDate(o.placed_at as string)})`,
        ORDER_STATUSES[o.status as OrderStatus] ?? (o.status as string),
        o.fulfillment === 'delivery' ? 'entrega' : o.fulfillment === 'pickup' ? 'retirada' : null,
        o.amount_cents !== null && o.currency ? orderAmount(o.amount_cents as number, o.currency as string) : null,
      ].filter(Boolean);
      const summary = ((o.summary as string | null) ?? '').replace(/\s+/g, ' ').slice(0, 160);
      return `- ${parts.join(' · ')}${summary ? `: ${summary}` : ''}`;
    }),
  ].join('\n');
}
