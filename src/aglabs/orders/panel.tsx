import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, BellRing, Clock3, MessageSquare, Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { orderAmount, orderDate, type OrderStatus, type QueueStage } from "./domain";
import { ORDERS_PATH } from "./paths";
import { AdvanceOrderButton, EditOrderButton, NewOrderButton } from "./order-editor";
import { OrdersRefresh } from "./refresh";
import type { OrderHandoff, OrderSnapshot, OrdersView } from "./store";

const control = buttonVariants({ variant: "outline", size: "lg" });
type Text = { t: Awaited<ReturnType<typeof getTranslations<"Orders">>>; locale: string };
const stageLabels = {
  novos: "stageNew", aceitos: "stageAccepted", producao: "stageProduction", entrega: "stageDelivery",
} as const satisfies Record<QueueStage, string>;
const statusLabels = {
  recebido: "received", pagamento_pendente: "pending", confirmado: "accepted", em_producao: "production",
  pronto: "ready", saiu_para_entrega: "inDelivery", concluido: "completed", cancelado: "cancelled",
} as const satisfies Record<OrderStatus, string>;

export function ordersHref(view: OrdersView, cursor?: string) {
  const params = new URLSearchParams();
  if (view.kind === "queue" && view.stage) params.set("etapa", view.stage);
  if (view.kind === "history") params.set("historico", "hoje");
  if (view.kind === "conversation") params.set("conversa", view.conversationId);
  if (cursor) params.set("cursor", cursor);
  return params.size ? `${ORDERS_PATH}?${params}` : ORDERS_PATH;
}

export function conversationHref(id: string) {
  return `/inbox?c=${encodeURIComponent(id)}`;
}

function Amount({ order, locale }: { order: OrderSnapshot; locale: string }) {
  return order.amount_cents !== null && order.currency
    ? <span className="font-semibold tabular-nums">{orderAmount(order.amount_cents, order.currency, locale)}</span> : null;
}

function OrderStage({ order, t }: { order: OrderSnapshot; t: Text["t"] }) {
  const status = order.status;
  const tone = status === "cancelado" ? "bg-destructive/10 text-destructive"
    : status === "concluido" ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
      : status === "saiu_para_entrega" ? "bg-sky-500/12 text-sky-800 dark:text-sky-300"
        : "bg-primary/12 text-card-foreground";
  return <span className={cn("rounded px-2 py-1 text-xs font-semibold", tone)}>{t(statusLabels[status])}</span>;
}

function OrderSummary({ order, t, locale }: { order: OrderSnapshot } & Text) {
  return <>
    <p className="text-sm text-muted-foreground">
      {orderDate(order.placed_at, locale)}{order.fulfillment ? ` · ${t(order.fulfillment)}` : ""}
    </p>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <OrderStage order={order} t={t} /><Amount order={order} locale={locale} />
    </div>
  </>;
}

function OrderCard({ order, t, locale }: { order: OrderSnapshot } & Text) {
  return <article data-order={order.reference} className={cn(
    "flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3.5 text-card-foreground",
    order.agent_closed && "border-primary/30 bg-[color-mix(in_srgb,var(--primary)_7%,var(--card))]",
  )}>
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="font-semibold [overflow-wrap:anywhere]">{order.customer_name || t("orderHeading", { reference: order.reference })}</h2>
        {order.customer_name && <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{order.reference}</span>}
      </div>
      {order.summary && <p className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{order.summary}</p>}
    </div>
    <OrderSummary order={order} t={t} locale={locale} />
    {order.agent_closed && <p className="text-xs text-muted-foreground">{t("agentClosed")}</p>}
    <div className="mt-2 flex flex-wrap gap-2">
      <AdvanceOrderButton order={order} className="w-full" />
      <Link href={`${ORDERS_PATH}/${order.id}`} prefetch={false}
        aria-label={t("detailsLabel", { reference: order.reference })} className={cn(control, "flex-1 border-primary/25 bg-primary/10")}>
        {t("details")}
      </Link>
      {order.conversation_id && <Link href={conversationHref(order.conversation_id)} prefetch={false}
        aria-label={t("conversationLabel", { reference: order.reference })} className={control}>
        <MessageSquare className="size-4" aria-hidden />
      </Link>}
    </div>
  </article>;
}

function OrderStickers({ rows, more, t, locale }: { rows: OrderHandoff[]; more: boolean } & Text) {
  if (rows.length === 0) return null;
  return <section className="space-y-3" aria-label={t("titleHuman")}>
    <div className="space-y-1">
      <h2 className="text-lg font-semibold">{t("titleHuman")}</h2>
      <p className="text-sm text-muted-foreground">{t("helperHuman")}</p>
    </div>
    <div className="flex flex-wrap gap-3" aria-live="polite">
      {rows.map(({ state, conversation_id, conversation, source_updated_at }) => {
        const called = state === "called";
        return <Link key={conversation_id} href={conversationHref(conversation_id)} prefetch={false}
          className={cn("flex w-48 max-w-full min-w-0 flex-col gap-2 rounded-md rounded-br-2xl border-t-[5px] px-3 py-2.5 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            called ? "border-t-[#deb009] bg-[#fff1a6] text-[#3e320f]" : "border-t-[#408358] bg-[#dff0e3] text-[#1d442b]")}
          data-handoff={state}>
          <span className="flex items-center gap-1.5 text-xs font-bold">
            {called ? <BellRing className="size-3.5 shrink-0" aria-hidden /> : <MessageSquare className="size-3.5 shrink-0" aria-hidden />}
            {t(called ? "waiting" : "claimed")}
          </span>
          <span className="font-semibold [overflow-wrap:anywhere]">{conversation?.contact?.name || t("linkedConversation")}</span>
          <span className="text-xs">{orderDate(source_updated_at, locale)} · {t("openConversation")}</span>
        </Link>;
      })}
    </div>
    {more && <p className="text-sm text-muted-foreground">{t("moreHandoffs", { count: rows.length })}</p>}
  </section>;
}

export async function OrdersPanel({ view, orders, handoffs, hasCursor }: {
  hasCursor: boolean;
  view: OrdersView;
  orders: { ok: true; rows: OrderSnapshot[]; next?: string } | { ok: false };
  handoffs: { ok: true; rows: OrderHandoff[]; more: boolean } | { ok: false } | null;
}) {
  const [t, locale] = await Promise.all([getTranslations("Orders"), getLocale()]);
  return <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-5">
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold">{t(view.kind === "history" ? "history" : view.kind === "conversation" ? "conversationOrders" : "page")}</h1>
        <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("subtitle")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {view.kind === "queue" ? <Link href={ordersHref({ kind: "history" })} prefetch={false} className={control}><Clock3 className="size-4" aria-hidden /> {t("history")}</Link>
          : <Link href={ORDERS_PATH} prefetch={false} className={control}><ArrowLeft className="size-4" aria-hidden /> {t("backQueue")}</Link>}
        <OrdersRefresh label={t("refresh")} auto={view.kind === "queue" && !hasCursor} />
        {view.kind !== "history" && <NewOrderButton conversationId={view.kind === "conversation" ? view.conversationId : undefined} />}
      </div>
    </header>
    {handoffs?.ok ? <OrderStickers rows={handoffs.rows} more={handoffs.more} t={t} locale={locale} />
      : handoffs && <p role="alert" className="text-sm text-muted-foreground">{t("handoffError")}</p>}
    {view.kind === "queue" && <form action={ORDERS_PATH} className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="orders-stage" className="font-medium">{t("stage")}</label>
      <select name="etapa" id="orders-stage" key={view.stage ?? "all"} defaultValue={view.stage ?? ""}
        className="h-9 rounded-lg border border-border bg-card px-2 text-card-foreground focus-visible:outline-ring">
        <option value="">{t("allStages")}</option>
        {Object.entries(stageLabels).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
      </select>
      <button type="submit" className={control}>{t("filter")}</button>
    </form>}
    {view.kind === "history" && <p className="text-sm text-muted-foreground">{t("historyHelp")}</p>}
    {view.kind === "conversation" && <p><Link href={conversationHref(view.conversationId)} className={control} prefetch={false}><MessageSquare className="size-4" aria-hidden /> {t("convBack")}</Link></p>}
    {!orders.ok ? <p role="alert" className="rounded-lg border border-border bg-card p-4">{t("loadError")}</p>
      : orders.rows.length === 0 ? <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground"><Package className="mr-2 inline size-4" aria-hidden /> {t("empty")}</p>
        : <section aria-label={t("page")} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
          {orders.rows.map((order) => <OrderCard key={order.id} order={order} t={t} locale={locale} />)}
        </section>}
    {((orders.ok && orders.next) || hasCursor) && <div className="flex flex-wrap gap-2">
      {orders.ok && orders.next && <Link href={ordersHref(view, orders.next)} prefetch={false} className={control}>{t("nextPage")}</Link>}
      {hasCursor && <Link href={ordersHref(view)} prefetch={false} className={control}>{t("firstPage")}</Link>}
    </div>}
  </div>;
}

export async function OrderDetail({ order }: { order: OrderSnapshot }) {
  const [t, locale] = await Promise.all([getTranslations("Orders"), getLocale()]);
  return <article className="mx-auto flex w-full max-w-3xl flex-col gap-4">
    <div><Link href={ORDERS_PATH} prefetch={false} className={control}><ArrowLeft className="size-4" aria-hidden /> {t("backQueue")}</Link></div>
    <div className="space-y-4 rounded-lg border border-border bg-card p-5 text-card-foreground">
      <h1 className="text-2xl font-bold [overflow-wrap:anywhere]">{t("orderHeading", { reference: order.reference })}</h1>
      {order.customer_name && <p className="font-medium [overflow-wrap:anywhere]">{order.customer_name}</p>}
      <OrderSummary order={order} t={t} locale={locale} />
      {order.summary && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{order.summary}</p>}
      <p className="text-sm text-muted-foreground">{order.origin === "crm"
        ? t("updatedAt", { when: orderDate(order.source_updated_at, locale) })
        : t("readOnly", { when: orderDate(order.source_updated_at, locale) })}</p>
      {order.agent_closed && <p className="text-xs text-muted-foreground">{t("agentClosed")}</p>}
      <div className="flex flex-wrap gap-2">
        <AdvanceOrderButton order={order} />
        {order.origin === "crm" && <EditOrderButton order={order} />}
        {order.conversation_id && <Link href={conversationHref(order.conversation_id)} prefetch={false} className={control}><MessageSquare className="size-4" aria-hidden /> {t("openConversation")}</Link>}
      </div>
    </div>
  </article>;
}
