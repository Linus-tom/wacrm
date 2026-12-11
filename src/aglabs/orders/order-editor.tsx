"use client";

// AG LABS: create and edit native orders (origin "crm") from the Pedidos
// panel. A compact side sheet, the same pattern as the Agenda's booking.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { nextOrderStatus, ORDER_STATUSES, type OrderStatus } from "./domain";
import type { OrderSnapshot } from "./store";

const statusLabels = {
  recebido: "received", pagamento_pendente: "pending", confirmado: "accepted", em_producao: "production",
  pronto: "ready", saiu_para_entrega: "inDelivery", concluido: "completed", cancelado: "cancelled",
} as const satisfies Record<OrderStatus, string>;

type Form = { customerName: string; summary: string; fulfillment: "" | "delivery" | "pickup"; amount: string; status: OrderStatus };

function amountText(cents: number | null) {
  return cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}

const field = "h-9 w-full rounded-lg border border-border bg-card px-2.5 text-sm text-card-foreground focus-visible:outline-2 focus-visible:outline-ring";

async function send(url: string, method: "POST" | "PATCH", body: object) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; reference?: string };
  return { ok: res.ok, data };
}

function OrderSheet({ open, onClose, order, conversationId, customerName }: {
  open: boolean;
  onClose: () => void;
  order?: OrderSnapshot;
  conversationId?: string;
  customerName?: string | null;
}) {
  const t = useTranslations("Orders");
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(() => ({
    customerName: order?.customer_name ?? customerName ?? "",
    summary: order?.summary ?? "",
    fulfillment: order?.fulfillment ?? "",
    amount: amountText(order?.amount_cents ?? null),
    status: order?.status ?? "recebido",
  }));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const statuses = (Object.keys(ORDER_STATUSES) as OrderStatus[])
    .filter((s) => order || (s !== "concluido" && s !== "cancelado"));

  return <Sheet open={open} onOpenChange={(next, event) => {
    if (saving) { event.cancel(); return; }
    if (!next) onClose();
  }}>
    <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[26rem]" showCloseButton={false} initialFocus={title}>
      <div className="border-b px-4 py-4 pr-14">
        <SheetTitle ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">
          {order ? t("orderHeading", { reference: order.reference }) : t("newOrder")}
        </SheetTitle>
        <SheetDescription>{order ? t("editHelp") : t("newHelp")}</SheetDescription>
        <SheetClose render={<Button type="button" variant="ghost" size="icon-sm" className="absolute top-4 right-4"
          aria-label={t("close")} disabled={saving} />}>
          <X className="size-4" />
        </SheetClose>
      </div>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError(null);
        const body = {
          customerName: form.customerName || null,
          summary: form.summary,
          fulfillment: form.fulfillment || null,
          amount: form.amount || null,
          status: form.status,
        };
        const { ok, data } = order
          ? await send(`/api/aglabs/orders/${order.id}`, "PATCH", { ...body, revision: order.source_revision })
          : await send("/api/aglabs/orders", "POST", { ...body, conversationId: conversationId ?? null });
        setSaving(false);
        if (!ok) { setError(data.error ?? t("saveError")); return; }
        toast.success(order ? t("saved") : t("created", { reference: data.reference ?? "" }));
        onClose();
        router.refresh();
      }}>
        <fieldset disabled={saving} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">{t("customer")}
            <input className={field} maxLength={120} value={form.customerName} autoComplete="off"
              onChange={(e) => set("customerName", e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">{t("items")}
            <textarea className={cn(field, "h-auto min-h-24 py-2")} rows={4} maxLength={500} required
              placeholder={t("itemsPlaceholder")} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">{t("fulfillmentLabel")}
              <select className={field} value={form.fulfillment}
                onChange={(e) => set("fulfillment", e.target.value as Form["fulfillment"])}>
                <option value="">{t("notInformed")}</option>
                <option value="delivery">{t("delivery")}</option>
                <option value="pickup">{t("pickup")}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">{t("amount")}
              <input className={field} inputMode="decimal" placeholder="0,00" value={form.amount}
                onChange={(e) => set("amount", e.target.value)} />
            </label>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium">{t("stage")}
            <select className={field} value={form.status} onChange={(e) => set("status", e.target.value as OrderStatus)}>
              {statuses.map((s) => <option key={s} value={s}>{t(statusLabels[s])}</option>)}
            </select>
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </fieldset>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>{t("cancel")}</Button>
          <Button type="submit" disabled={saving || !form.summary.trim()} aria-busy={saving}>
            {order ? t("save") : t("create")}
          </Button>
        </div>
      </form>
    </SheetContent>
  </Sheet>;
}

export function NewOrderButton({ conversationId, customerName }: { conversationId?: string; customerName?: string | null }) {
  const t = useTranslations("Orders");
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return <>
    <Button size="lg" type="button" onClick={() => { setKey((k) => k + 1); setOpen(true); }}>
      <Plus className="size-4" aria-hidden /> {t("newOrder")}
    </Button>
    {open && <OrderSheet key={key} open onClose={() => setOpen(false)} conversationId={conversationId} customerName={customerName} />}
  </>;
}

export function EditOrderButton({ order }: { order: OrderSnapshot }) {
  const t = useTranslations("Orders");
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="outline" size="lg" type="button" onClick={() => setOpen(true)}>
      <Pencil className="size-4" aria-hidden /> {t("edit")}
    </Button>
    {open && <OrderSheet open onClose={() => setOpen(false)} order={order} />}
  </>;
}

/** One click to the usual next stage, from the card or the detail. */
export function AdvanceOrderButton({ order, className }: { order: OrderSnapshot; className?: string }) {
  const t = useTranslations("Orders");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const next = nextOrderStatus(order.status, order.fulfillment);
  if (order.origin !== "crm" || !next) return null;
  const label = t(statusLabels[next]);
  return <Button variant="outline" size="lg" type="button" className={className} disabled={busy || pending}
    aria-busy={busy || pending} title={t("advanceTo", { stage: label })} onClick={async () => {
      setBusy(true);
      const { ok, data } = await send(`/api/aglabs/orders/${order.id}`, "PATCH", {
        revision: order.source_revision, status: next, customerName: order.customer_name, summary: order.summary,
        fulfillment: order.fulfillment, amount: order.amount_cents === null ? null : order.amount_cents / 100,
      });
      setBusy(false);
      if (!ok) { toast.error(data.error ?? t("saveError")); return; }
      startTransition(() => router.refresh());
    }}>
    <ChevronRight className="size-4" aria-hidden /> {label}
  </Button>;
}
