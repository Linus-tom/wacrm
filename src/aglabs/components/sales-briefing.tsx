"use client";

// AG LABS: Briefing do dia (#47). What deserves attention in sales today,
// computed by the CRM (no AI, instant). Each item can go to the assistant,
// which reads the conversation and prepares a follow-up to review.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useAssistant } from "@/aglabs/assistant/context";
import { useAssistantChat } from "@/aglabs/assistant/chat";
import { money, type Insights } from "@/aglabs/sales/insights";

interface Item {
  key: string;
  who: string;
  what: string;
  conversationId: string | null;
  ask: string | null;
}

const PER_GROUP = 3;

function items(i: Insights): { title: string; rows: Item[] }[] {
  const c = i.stats.currency;
  return [
    {
      title: "Negócios parados",
      rows: i.stalled.map((s) => ({
        key: `s-${s.dealId}`,
        who: s.contactName,
        what: `${s.title} · ${money(s.value, s.currency)} · ${s.idleDays} dias sem atualização`,
        conversationId: s.conversationId,
        ask: `Prepare um follow-up para ${s.contactName} sobre "${s.title}" (parado há ${s.idleDays} dias). Use o histórico e diga o próximo passo.`,
      })),
    },
    {
      title: "Pararam de responder",
      rows: i.followUps.map((f) => ({
        key: `f-${f.conversationId}`,
        who: f.contactName,
        what: `sem resposta há ${f.silentDays} dias${f.openValue ? ` · ${money(f.openValue, c)} em aberto` : ""}`,
        conversationId: f.conversationId,
        ask: `${f.contactName} parou de responder há ${f.silentDays} dias. Analise o histórico e prepare uma mensagem para retomar.`,
      })),
    },
    {
      title: "Leads quentes",
      rows: i.leads
        .filter((l) => l.heat === "quente")
        .map((l) => ({
          key: `l-${l.contactId}`,
          who: l.contactName,
          what: l.reasons.slice(0, 2).join(" · "),
          conversationId: l.conversationId,
          ask: `Como avanço com ${l.contactName}? Sugira argumentos e a próxima mensagem.`,
        })),
    },
    {
      title: "Para reativar",
      rows: i.reactivation.map((r) => ({
        key: `r-${r.contactId}`,
        who: r.contactName,
        what: `comprou ${money(r.wonValue, c)} · ${r.quietDays} dias sem contato`,
        conversationId: r.conversationId,
        ask: `${r.contactName} é cliente antigo e está há ${r.quietDays} dias sem contato. Prepare uma mensagem de reativação.`,
      })),
    },
  ].filter((g) => g.rows.length > 0);
}

/** `quiet`: render nothing while loading, on failure or with nothing to show (Início). */
export function SalesBriefing({ className, quiet }: { className?: string; quiet?: boolean }) {
  const { accountId, isViewer } = useAuth();
  const { profile } = useAssistant();
  const { send, busy } = useAssistantChat();
  const router = useRouter();
  const [data, setData] = useState<Insights | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!accountId) return;
    let live = true;
    fetch("/api/aglabs/sales", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: Insights) => {
        if (!live) return;
        setData(d);
        setFailed(false);
      })
      .catch((err) => {
        console.error("[aglabs/sales] briefing failed", err);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [accountId, attempt]);

  if (quiet && (failed || !data || (items(data).length === 0 && data.stats.openDeals === 0))) return null;
  if (failed) {
    return (
      <section className={cn("rounded-xl border border-border p-4 text-sm text-muted-foreground", className)}>
        Não consegui montar o briefing agora.{" "}
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
          <RefreshCw className="size-3.5" /> Tentar de novo
        </button>
      </section>
    );
  }
  if (!data) return <section aria-busy className={cn("h-24 animate-pulse rounded-xl bg-muted/50", className)} />;

  const groups = items(data);
  const canAsk = !isViewer;
  const ask = (item: Item) => {
    if (!item.ask || busy) return;
    void send(item.ask, item.conversationId ? { focus: { conversationId: item.conversationId } } : undefined);
    router.push("/assistente");
  };
  const { stats } = data;

  return (
    <section className={cn("rounded-xl border border-border", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Briefing do dia</h2>
          <p className="text-xs text-muted-foreground">
            {stats.openDeals === 1 ? "1 negócio aberto" : `${stats.openDeals} negócios abertos`} · {money(stats.openValue, stats.currency)}
            {stats.winRate !== null && ` · conversão ${stats.winRate}% em ${stats.windowDays} dias`}
            {stats.bottleneck && ` · gargalo em ${stats.bottleneck.stage}`}
          </p>
        </div>
        {canAsk && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void send("Faça meu briefing comercial de hoje: prioridades, riscos e o próximo passo de cada negócio.");
              router.push("/assistente");
            }}
            className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
          >
            Analisar com {profile.name}
          </button>
        )}
      </header>
      {groups.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          Nada parado no funil. {data.awaitingReply > 0 ? `${data.awaitingReply} conversa(s) esperando resposta.` : "Tudo em dia."}
        </p>
      ) : (
        <div className="divide-y divide-border">
          {groups.map((g) => (
            <div key={g.title} className="px-4 py-3">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</p>
              <ul className="space-y-1">
                {g.rows.slice(0, PER_GROUP).map((item) => (
                  <li key={item.key} className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/60">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{item.who}</p>
                      <p className="truncate text-xs text-muted-foreground">{item.what}</p>
                    </div>
                    {canAsk && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => ask(item)}
                        className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
                      >
                        Preparar mensagem
                      </button>
                    )}
                    {item.conversationId && (
                      <Link
                        href={`/inbox?c=${item.conversationId}`}
                        aria-label={`Abrir conversa com ${item.who}`}
                        className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <ChevronRight className="size-4" />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
