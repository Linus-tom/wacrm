"use client";

// AG LABS: the agent page when the company's customer service is an agent
// managed by AG LABS (Bia, Jasmim…). Same layout as the native agent page,
// but AI, instructions and name are set by AG LABS: the company tests it as
// a customer, pauses or resumes it and changes its avatar.
import { useState } from "react";
import { toast } from "sonner";
import { AlarmClock, AlertTriangle, Pencil, Settings2, Undo2 } from "lucide-react";
import Link from "next/link";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { AttendantSummary } from "@/aglabs/attendant/config";
import { AgentAvatar } from "./assistant-avatar";
import { AssistantStudioPanel } from "./assistant-studio";
import { SidePanel } from "./side-panel";
import { Group, PanelHeader, Row } from "./settings-rows";
import { AUTO_RESUME_CHOICES, REMINDER_CHOICES, minutesLabel } from "@/aglabs/attendant/labels";
import { AgentTestChat, type TestTurn } from "./agent-test-chat";

export function ManagedAgent({
  attendant,
  canEdit,
  onPause,
  onUpdate,
}: {
  attendant: AttendantSummary;
  canEdit: boolean;
  onPause: (paused: boolean) => Promise<string | null>;
  onUpdate?: (patch: { autoResumeMinutes?: number; handoffReminderMinutes?: number }) => Promise<string | null>;
}) {
  const [panel, setPanel] = useState<null | "avatar" | "handoff">(null);
  const [saving, setSaving] = useState(false);
  const [turns, setTurns] = useState<TestTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const name = attendant.name;
  const answering = attendant.enabled && !attendant.paused;
  const about = ["Personalizado pela AG LABS", ...(attendant.modules.includes("agenda") ? ["Agenda"] : [])].join(" · ");

  const saveTiming = async (patch: { autoResumeMinutes?: number; handoffReminderMinutes?: number }) => {
    if (!onUpdate) return;
    const error = await onUpdate(patch);
    if (error) toast.error(error);
    else toast.success("Salvo");
  };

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
            onClick={() => canEdit && setPanel((v) => (v === "avatar" ? null : "avatar"))}
            disabled={!canEdit}
            title={canEdit ? "Avatar" : undefined}
            aria-expanded={canEdit ? panel === "avatar" : undefined}
            className={cn(
              "aglabs-avatar-host flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1 text-left",
              canEdit && "hover:bg-muted"
            )}
          >
            <AgentAvatar size={30} state={busy ? "thinking" : "idle"} decorative />
            <span className="truncate text-sm font-semibold text-foreground">{name}</span>
            {canEdit && <Pencil className="size-3 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
          </button>
          <p className="min-w-0 truncate text-xs text-muted-foreground" title={about}>
            {about}
          </p>
          {canEdit && onUpdate && (
            <button
              type="button"
              onClick={() => setPanel((v) => (v === "handoff" ? null : "handoff"))}
              aria-expanded={panel === "handoff"}
              title="Transferências para a equipe"
              className="ml-auto inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Settings2 className="size-4" aria-hidden="true" />
              <span className="sr-only">Transferências para a equipe</span>
            </button>
          )}
          <label
            className={cn(
              !(canEdit && onUpdate) && "ml-auto",
              "flex shrink-0 items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs font-medium",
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

        {attendant.enabled && attendant.blockingAutomations.length > 0 && (
          <div className="mx-4 mt-2 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 sm:mx-6 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <p className="min-w-0">
              {name} não responde enquanto houver automação que responde mensagens ligada:{" "}
              <strong>{attendant.blockingAutomations.join(", ")}</strong>. Desligue-a em{" "}
              <Link href="/automacoes" className="underline underline-offset-2">
                Automações
              </Link>{" "}
              ou troque o gatilho.
            </p>
          </div>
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

      <SidePanel open={panel === "avatar"} onClose={() => setPanel(null)} title={`Avatar de ${name}`}>
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title="Avatar" onClose={() => setPanel(null)} />
          <AssistantStudioPanel target="agent" lockedName={name} onDone={() => setPanel(null)} />
        </div>
      </SidePanel>

      <SidePanel open={panel === "handoff"} onClose={() => setPanel(null)} title="Transferências para a equipe">
        <div className="flex min-h-0 flex-1 flex-col">
          <PanelHeader title="Transferências" onClose={() => setPanel(null)} />
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
            <Group
              title="Quando a equipe não responde"
              caption={`Vale para conversas que ${name} passou para a equipe ou que alguém assumiu.`}
            >
              <Row icon={AlarmClock} label="Lembrar a equipe">
                <MinutesSelect
                  value={attendant.handoffReminderMinutes}
                  choices={REMINDER_CHOICES}
                  never="Não lembrar"
                  label="Lembrar a equipe depois de"
                  onChange={(m) => void saveTiming({ handoffReminderMinutes: m })}
                />
              </Row>
              <Row icon={Undo2} label={`${name} retoma sozinha`}>
                <MinutesSelect
                  value={attendant.autoResumeMinutes}
                  choices={AUTO_RESUME_CHOICES}
                  never="Nunca"
                  label={`${name} retoma depois de`}
                  onChange={(m) => void saveTiming({ autoResumeMinutes: m })}
                />
              </Row>
            </Group>
            <p className="mt-3 px-1 text-[11px] leading-snug text-muted-foreground">
              {name} só retoma quando o cliente escreve de novo e ninguém da equipe mandou mensagem nesse tempo. Ela volta
              sabendo o que a equipe já disse. Encerrar a conversa também devolve para {name}.
            </p>
          </div>
        </div>
      </SidePanel>
    </div>
  );
}

function MinutesSelect({
  value,
  choices,
  never,
  label,
  onChange,
}: {
  value: number;
  choices: readonly number[];
  never: string;
  label: string;
  onChange: (minutes: number) => void;
}) {
  const text = (m: number) => (m === 0 ? never : minutesLabel(m));
  return (
    <Select value={String(value)} onValueChange={(v) => v != null && onChange(Number(v))}>
      <SelectTrigger size="sm" aria-label={label} className="h-7 w-auto min-w-24 text-xs">
        <SelectValue>{text(value)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {choices.map((m) => (
          <SelectItem key={m} value={String(m)}>
            {text(m)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
