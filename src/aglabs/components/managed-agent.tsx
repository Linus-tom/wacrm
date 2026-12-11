"use client";

// AG LABS: the agent page when the company's customer service is an agent
// managed by AG LABS (Bia, Jasmim…). Same layout as the native agent page:
// the avatar and name open the settings panel (Tom style), the switch on top
// pauses or resumes it. AI, instructions and name are set by AG LABS; the
// company changes the avatar and its Transferências.
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, Pencil } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { AttendantSummary } from "@/aglabs/attendant/config";
import { MODULE_NAV } from "@/aglabs/nav";
import { AgentAvatar } from "./assistant-avatar";
import { AssistantStudioPanel } from "./assistant-studio";
import { SidePanel } from "./side-panel";
import { Group, PanelHeader, Row } from "./settings-rows";
import { HandoffTimingGroup } from "./agent-controls";
import { AgentTestChat, type TestTurn } from "./agent-test-chat";

export function ManagedAgent({
  attendant,
  canEdit,
  onPause,
}: {
  attendant: AttendantSummary;
  canEdit: boolean;
  onPause: (paused: boolean) => Promise<string | null>;
}) {
  const [panel, setPanel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [turns, setTurns] = useState<TestTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const name = attendant.name;
  const answering = attendant.enabled && !attendant.paused;

  const toggle = async (on: boolean) => {
    setSaving(true);
    const error = await onPause(!on);
    setSaving(false);
    if (error) toast.error(error);
    else toast.success(on ? `${name} está atendendo` : `${name} em pausa`);
  };

  return (
    <div className="relative -m-4 flex h-[calc(100%+2rem)] min-h-0 sm:-m-6 sm:h-[calc(100%+3rem)]">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-3 sm:px-6">
          <button
            type="button"
            onClick={() => canEdit && setPanel((v) => !v)}
            disabled={!canEdit}
            title={canEdit ? "Configurações" : undefined}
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
          <AnsweringSwitch
            checked={answering}
            disabled={!canEdit || saving || !attendant.enabled}
            onChange={(on) => void toggle(on)}
            label={!attendant.enabled ? "Aguardando ativação" : undefined}
          />
        </div>

        {attendant.enabled && attendant.blockingAutomations.length > 0 && (
          <BlockingAutomationsNote name={name} automations={attendant.blockingAutomations} />
        )}

        <div className="flex min-h-0 flex-1 justify-center px-4 pb-4 sm:px-6">
          <div className="flex min-h-0 w-full max-w-3xl flex-col">
            <AgentTestChat
              turns={turns}
              setTurns={setTurns}
              busy={busy}
              setBusy={setBusy}
              handoffLabel="a equipe"
              autoReply={answering}
              actionHint={attendant.modules.includes("agenda")
                ? "Os agendamentos feitos neste teste são salvos na Agenda."
                : undefined}
              suggestions={
                attendant.modules.includes("agenda")
                  ? ["Quero marcar uma consulta", "Quanto custa?", "Quero falar com uma pessoa"]
                  : ["Quanto custa?", "Quero falar com uma pessoa"]
              }
            />
          </div>
        </div>
      </div>

      <SidePanel open={panel} onClose={() => setPanel(false)} title={`Configurações de ${name}`}>
        <ManagedAgentSettings key={String(panel)} attendant={attendant} onClose={() => setPanel(false)} />
      </SidePanel>
    </div>
  );
}

/** The panel: avatar (the pencil opens the studio), what it does, Transferências. */
function ManagedAgentSettings({ attendant, onClose }: { attendant: AttendantSummary; onClose: () => void }) {
  const router = useRouter();
  const [view, setView] = useState<"main" | "look">("main");
  const name = attendant.name;
  const modules = attendant.modules.filter((m) => MODULE_NAV[m]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        title={view === "main" ? "Configurações" : "Personalizar"}
        onBack={view === "main" ? undefined : () => setView("main")}
        onClose={onClose}
      />
      {view === "main" ? (
        <div className="aglabs-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <div className="flex flex-col items-center gap-1 pt-5 pb-4">
            <button
              type="button"
              onClick={() => setView("look")}
              aria-label={`Personalizar o avatar de ${name}`}
              className="aglabs-avatar-host relative rounded-2xl"
            >
              <AgentAvatar size={72} decorative />
              <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm">
                <Pencil className="size-3" />
              </span>
            </button>
            <p className="mt-2 text-sm font-semibold text-foreground">{name}</p>
            <p className="text-xs text-muted-foreground">Atende seus clientes no WhatsApp</p>
          </div>

          {modules.length > 0 && (
            <Group title="Módulos da empresa">
              {modules.map((m) => {
                const item = MODULE_NAV[m]!;
                return <Row key={m} icon={item.icon} label={item.label} onClick={() => router.push(item.href)} />;
              })}
            </Group>
          )}
          <HandoffTimingGroup agentName={name} />
        </div>
      ) : (
        <AssistantStudioPanel target="agent" lockedName={name} onDone={() => setView("main")} />
      )}
    </div>
  );
}

/** The switch on top of the agent page: who answers on its own. Same for both agents. */
export function AnsweringSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  /** Replaces "Atendendo" / "Em pausa" (e.g. waiting for AG LABS). */
  label?: string;
}) {
  return (
    <label
      className={cn(
        "ml-auto flex shrink-0 items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs font-medium",
        checked ? "text-foreground" : "text-muted-foreground"
      )}
    >
      <Switch checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on === true)} />
      {label ?? (checked ? "Atendendo" : "Em pausa")}
    </label>
  );
}

/** Message-level automations make any AI stand down (auto-reply.ts). */
export function BlockingAutomationsNote({ name, automations }: { name: string; automations: string[] }) {
  const many = automations.length > 1;
  return (
    <p className="mx-4 mt-2 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-foreground sm:mx-6">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-500" aria-hidden="true" />
      <span>
        {name} não responde enquanto {many ? "as automações" : "a automação"}{" "}
        {automations.map((n) => `“${n}”`).join(", ")} {many ? "responderem" : "responder"} mensagens.{" "}
        <Link href="/automations" className="font-medium text-primary hover:underline">
          Ver automações
        </Link>
      </span>
    </p>
  );
}
