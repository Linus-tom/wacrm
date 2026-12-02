"use client";

// AG LABS: the customer-service agent in Modo Assistente ("Treine seu
// agente"). Upstream's /agents keeps every option for Modo Avançado; this
// page is the same agent in three steps: connect the AI (subscription or
// key), its behavior, and what it knows. Then a test chat. Everything is
// saved in upstream's ai_configs and knowledge base, so both modes agree.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AiKnowledgeCard } from "@/components/settings/ai-knowledge";
import { AiPlayground } from "@/components/agents/ai-playground";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { canEditSettings } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/client";
import { invalidateAiAccountStatus } from "@/lib/ai/account-status-cache";
import { fetchAccountMembers, memberLabel } from "@/lib/account/members";
import { useAssistant } from "@/aglabs/assistant/context";
import { loadAiConfigState, saveAiConfig, type AiConfigState } from "@/aglabs/agent/ai-config-client";
import { AiConnect } from "./ai-connect";

const QUEUE = "__queue__";
type AccountMember = Awaited<ReturnType<typeof fetchAccountMembers>>[number];

export function AgentPage() {
  const { account, accountId, accountRole } = useAuth();
  const canEdit = accountRole ? canEditSettings(accountRole) : false;
  const { profile } = useAssistant();
  const [config, setConfig] = useState<AiConfigState | null>(null);
  const [members, setMembers] = useState<AccountMember[]>([]);
  const [responders, setResponders] = useState<string[]>([]);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<string | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    try {
      setConfig(await loadAiConfigState());
    } catch {
      setConfig({ configured: false });
    }
  }, []);

  useEffect(() => {
    void reload();
    void fetchAccountMembers().then(setMembers);
  }, [reload]);

  // Message-level automations make the agent stand down (upstream rule:
  // the customer never gets two answers), so say which ones.
  useEffect(() => {
    if (!accountId) return;
    createClient()
      .from("automations")
      .select("name")
      .eq("account_id", accountId)
      .eq("is_active", true)
      .in("trigger_type", ["new_message_received", "keyword_match"])
      .then(({ data }) => setResponders((data ?? []).map((r) => r.name as string)));
  }, [accountId]);

  const connected = !!config?.configured && !!config.has_key;
  const about = profile.businessSummary.trim() ? `${account?.name ?? "A empresa"}: ${profile.businessSummary.trim()}` : "";
  const promptValue = prompt ?? config?.system_prompt ?? about;
  const handoffValue = handoff ?? config?.handoff_agent_id ?? "";
  const maxValue = max ?? config?.auto_reply_max_per_conversation ?? 3;
  const handoffMember = members.find((m) => m.user_id === handoffValue);
  const handoffLabel = !handoffValue ? "A fila da equipe" : handoffMember ? memberLabel(handoffMember) : "Atendente";
  const dirty =
    !!config &&
    (promptValue !== (config.system_prompt ?? "") ||
      handoffValue !== (config.handoff_agent_id ?? "") ||
      maxValue !== (config.auto_reply_max_per_conversation ?? 3));

  const save = async (patch: Parameters<typeof saveAiConfig>[1], done = "Salvo") => {
    if (!config) return;
    setSaving(true);
    try {
      await saveAiConfig(config, patch);
      if (accountId) invalidateAiAccountStatus(accountId);
      await reload();
      setPrompt(null);
      setHandoff(null);
      setMax(null);
      toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui salvar.");
    } finally {
      setSaving(false);
    }
  };

  if (!config) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando…
      </div>
    );
  }

  const autoReply = connected && config.auto_reply_enabled === true;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 pb-10">
      {/* The page title is in the top bar (ASSISTENTE_TITLES). */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          Responde seus clientes no WhatsApp com a voz da empresa e passa para a equipe quando não souber.
        </p>
        <label className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 text-sm">
          <Switch
            checked={autoReply}
            disabled={!connected || !canEdit || saving}
            onCheckedChange={(on) =>
              save({ auto_reply_enabled: on === true, is_active: true }, on ? "O agente vai responder sozinho" : "Agente pausado")
            }
          />
          <span className="font-medium text-foreground">{autoReply ? "Respondendo sozinho" : "Pausado"}</span>
        </label>
      </header>

      {autoReply && responders.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
          <span>
            Enquanto {responders.length > 1 ? "as automações" : "a automação"} {responders.map((n) => `“${n}”`).join(", ")}{" "}
            {responders.length > 1 ? "responderem" : "responder"} mensagens, o agente fica em silêncio para o cliente não receber duas
            respostas. <Link href="/automations" className="font-medium text-primary hover:underline">Ver automações</Link>
          </span>
        </p>
      )}

      {!canEdit && (
        <p className="text-sm text-muted-foreground">Só administradores mudam o agente. Você pode testá-lo abaixo.</p>
      )}

      {canEdit && (
        <>
          <Section n={1} title="Conectar a IA" done={connected}>
            <AiConnect onConnected={reload} about={about || null} />
          </Section>

          <Section n={2} title="Comportamento" done={connected && !!config.system_prompt} muted={!connected}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="aglabs-agent-prompt">Contexto do negócio e instruções</Label>
                <Textarea
                  id="aglabs-agent-prompt"
                  rows={6}
                  maxLength={8000}
                  value={promptValue}
                  disabled={!connected}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    "Ex.: Somos a Barbearia do Zé, em Rio Verde. Atendemos de terça a sábado, das 9h às 19h. " +
                    "Fale de um jeito simpático e direto. Para agendar, peça o dia e o horário."
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Quem é a empresa e como o agente deve falar. Preços, políticas e dúvidas frequentes ficam melhor na base de conhecimento.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                <div className="flex flex-col gap-1.5">
                  <Label>Quando não souber responder, passar para</Label>
                  <Select
                    value={handoffValue || QUEUE}
                    onValueChange={(v) => setHandoff(!v || v === QUEUE ? "" : String(v))}
                    disabled={!connected}
                  >
                    <SelectTrigger>
                      <SelectValue>{handoffLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={QUEUE}>A fila da equipe</SelectItem>
                      {members.map((m) => (
                        <SelectItem key={m.user_id} value={m.user_id}>
                          {memberLabel(m)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="aglabs-agent-max">Respostas por conversa</Label>
                  <Input
                    id="aglabs-agent-max"
                    type="number"
                    min={1}
                    max={20}
                    value={maxValue}
                    disabled={!connected}
                    onChange={(e) => setMax(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-24"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!connected || !dirty || saving}
                  onClick={() =>
                    save({
                      system_prompt: promptValue.trim() || null,
                      handoff_agent_id: handoffValue || null,
                      auto_reply_max_per_conversation: maxValue,
                    })
                  }
                >
                  {saving ? "Salvando…" : "Salvar"}
                </Button>
              </div>
            </div>
          </Section>

          <Section n={3} title="Base de conhecimento" done={false} muted={!connected}>
            <div
              className={cn(
                "[&_[data-slot=card-header]]:hidden [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:bg-transparent",
                "[&_[data-slot=card]]:py-0 [&_[data-slot=card]]:shadow-none [&_[data-slot=card-content]]:px-0"
              )}
            >
              <AiKnowledgeCard accountId={accountId} canEdit={canEdit} hasEmbeddingsKey={config.has_embeddings_key === true} />
            </div>
          </Section>
        </>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-foreground">Testar</h2>
        <div className="[&>div]:h-[420px] [&>div]:min-h-0">
          <AiPlayground />
        </div>
      </section>
    </div>
  );
}

function Section({
  n,
  title,
  done,
  muted,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card p-4 sm:p-5", muted && "opacity-60")}>
      <div className="mb-3 flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-xs font-semibold",
            done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
          )}
        >
          {done ? <Check className="size-3.5" /> : n}
        </span>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </div>
      {children}
    </section>
  );
}
