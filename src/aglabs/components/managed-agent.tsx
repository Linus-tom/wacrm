"use client";

// AG LABS: the agent page when the company's customer service is an agent
// managed by AG LABS (Bia, Jasmim…). Same layout as the native agent page,
// but AI, instructions and name are set by AG LABS: the company tests it as
// a customer, pauses or resumes it and changes its avatar.
import { useState } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { AttendantSummary } from "@/aglabs/attendant/config";
import { AGENT_STATS_DAYS } from "@/aglabs/agent/agent-stats";
import { AgentAvatar } from "./assistant-avatar";
import { AssistantStudioPanel } from "./assistant-studio";
import { SidePanel } from "./side-panel";
import { PanelHeader } from "./settings-rows";
import { AgentTestChat, type TestTurn } from "./agent-test-chat";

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
  const [turns, setTurns] = useState<TestTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const name = attendant.name;
  const answering = attendant.enabled && !attendant.paused;
  const about = ["Personalizado pela AG LABS", ...(attendant.modules.includes("agenda") ? ["Agenda"] : [])].join(" · ");

  const toggle = async (on: boolean) => {
    setSaving(true);
    const error = await onPause(!on);
    setSaving(false);
    if (error) toast.error(error);
    else toast.success(on ? `${name} voltou a responder` : `${name} pausada`);
  };

  return (
    <div className="relative -m-4 flex h-[calc(100%+2rem)] min-h-0 sm:-m-6 sm:h-[calc(100%+3rem)]">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-3 sm:px-6">
          <button
            type="button"
            onClick={() => canEdit && setPanel((v) => !v)}
            disabled={!canEdit}
            title={canEdit ? "Avatar" : undefined}
            aria-expanded={canEdit ? panel : undefined}
            className={cn(
              "aglabs-avatar-host flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left",
              canEdit && "hover:bg-muted"
            )}
          >
            <AgentAvatar size={30} state={busy ? "thinking" : "idle"} decorative />
            <span className="truncate text-sm font-semibold text-foreground">{name}</span>
            {canEdit && <Pencil className="size-3 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
          </button>
          <p className="min-w-0 truncate text-xs text-muted-foreground" title={stats ? `${AGENT_STATS_DAYS} dias: ${stats}` : about}>
            {stats ? `${AGENT_STATS_DAYS} dias: ${stats}` : about}
          </p>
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

        <div className="flex min-h-0 flex-1 justify-center px-4 pb-4 sm:px-6">
          <div className="flex min-h-0 w-full max-w-3xl flex-col">
            <AgentTestChat
              turns={turns}
              setTurns={setTurns}
              busy={busy}
              setBusy={setBusy}
              handoffLabel="a equipe"
              autoReply={answering}
              suggestions={
                attendant.modules.includes("agenda")
                  ? ["Quero marcar uma consulta", "Quanto custa?", "Quero falar com uma pessoa"]
                  : ["Quanto custa?", "Quero falar com uma pessoa"]
              }
              pausedHint=" Quando gostar das respostas, ligue ao lado."
            />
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
