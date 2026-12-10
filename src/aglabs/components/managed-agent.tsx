"use client";

// AG LABS: the agent page when the company's customer service is an agent
// managed by AG LABS (Bia, Jasmim…). Instructions, AI and name are defined
// by AG LABS; the company sees what it does, pauses or resumes it and can
// change its avatar.
import { useState } from "react";
import { toast } from "sonner";
import { CalendarCheck, MessageCircle, Pencil, ShieldCheck, UserRound } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { AttendantSummary } from "@/aglabs/attendant/config";
import { AGENT_STATS_DAYS } from "@/aglabs/agent/agent-stats";
import { AgentAvatar } from "./assistant-avatar";
import { AssistantStudioPanel } from "./assistant-studio";
import { SidePanel } from "./side-panel";
import { PanelHeader } from "./settings-rows";

export function ManagedAgent({
  attendant,
  canEdit,
  stats,
  onPause,
}: {
  attendant: AttendantSummary;
  canEdit: boolean;
  stats: string | null;
  onPause: (paused: boolean) => Promise<string | null>;
}) {
  const [panel, setPanel] = useState(false);
  const [saving, setSaving] = useState(false);
  const name = attendant.name;
  const answering = attendant.enabled && !attendant.paused;

  const toggle = async (on: boolean) => {
    setSaving(true);
    const error = await onPause(!on);
    setSaving(false);
    if (error) toast.error(error);
    else toast.success(on ? `${name} voltou a responder` : `${name} pausada`);
  };

  const items = [
    { icon: MessageCircle, text: "Responde seus clientes no WhatsApp com as instruções definidas pela AG LABS." },
    ...(attendant.modules.includes("agenda")
      ? [{ icon: CalendarCheck, text: "Marca, remarca e desmarca na Agenda, sempre dentro do expediente." }]
      : []),
    { icon: UserRound, text: "Quando não deve responder, passa a conversa para a equipe e avisa nas notificações." },
    { icon: ShieldCheck, text: "Para mudar instruções, valores ou regras, fale com a AG LABS." },
  ];

  return (
    <div className="relative -m-4 flex h-[calc(100%+2rem)] min-h-0 sm:-m-6 sm:h-[calc(100%+3rem)]">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-3 sm:px-6">
          <button
            type="button"
            onClick={() => canEdit && setPanel((v) => !v)}
            disabled={!canEdit}
            title={canEdit ? "Personalizar avatar" : undefined}
            aria-expanded={canEdit ? panel : undefined}
            className={cn(
              "aglabs-avatar-host flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left",
              canEdit && "hover:bg-muted"
            )}
          >
            <AgentAvatar size={30} decorative />
            <span className="truncate text-sm font-semibold text-foreground">{name}</span>
            {canEdit && <Pencil className="size-3 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
          </button>
          {stats && (
            <p className="min-w-0 truncate text-xs text-muted-foreground" title={stats}>
              {AGENT_STATS_DAYS} dias: {stats}
            </p>
          )}
          <label
            className={cn(
              "ml-auto flex shrink-0 items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs font-medium",
              answering ? "text-foreground" : "text-muted-foreground"
            )}
          >
            <Switch
              checked={answering}
              disabled={!canEdit || saving || !attendant.enabled}
              onCheckedChange={(on) => void toggle(on === true)}
            />
            {!attendant.enabled ? "Aguardando ativação" : answering ? "Respondendo sozinha" : "Pausada"}
          </label>
        </div>

        <div className="flex min-h-0 flex-1 justify-center overflow-y-auto px-4 py-8 sm:px-6 aglabs-scroll">
          <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
            <AgentAvatar size={72} decorative />
            <div>
              <p className="font-semibold text-foreground">{name}</p>
              <p className="text-xs text-muted-foreground">Agente personalizado pela AG LABS</p>
            </div>
            <ul className="mt-2 w-full space-y-2 rounded-xl border border-border bg-card p-4 text-left text-sm">
              {items.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-2.5">
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="text-foreground">{text}</span>
                </li>
              ))}
            </ul>
            {!attendant.enabled && (
              <p className="text-xs text-muted-foreground">A AG LABS ainda vai ativar {name} nesta empresa.</p>
            )}
          </div>
        </div>
      </div>

      <SidePanel open={panel} onClose={() => setPanel(false)} title={`Avatar de ${name}`}>
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title="Avatar" onClose={() => setPanel(false)} />
          <AssistantStudioPanel target="agent" lockedName={name} onDone={() => setPanel(false)} />
        </div>
      </SidePanel>
    </div>
  );
}
