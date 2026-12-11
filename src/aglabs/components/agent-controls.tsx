"use client";

// AG LABS: small controls shared by the agent's setup and settings panels
// (native agent and managed agent alike).
import { useState } from "react";
import { AlarmClock, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { memberLabel } from "@/lib/account/members";
import type { AccountMember } from "@/aglabs/agent/use-agent";
import { useAssistant, type AssistantProfile } from "@/aglabs/assistant/context";
import { AUTO_RESUME_CHOICES, REMINDER_CHOICES, minutesLabel } from "@/aglabs/attendant/labels";
import { Group, Row } from "./settings-rows";

/** Same look as the other in-row selects of the settings panels. */
const IN_ROW_TRIGGER = "h-7 border-0 bg-transparent px-1.5 text-xs text-muted-foreground shadow-none";

const QUEUE = "__queue__";

/** Who gets the conversation when the agent can't answer: "" is the team queue. */
export function HandoffSelect({
  value,
  onChange,
  members,
  disabled,
  compact,
}: {
  value: string;
  onChange: (userId: string) => void;
  members: AccountMember[];
  disabled?: boolean;
  compact?: boolean;
}) {
  const member = members.find((m) => m.user_id === value);
  const label = !value ? "A fila da equipe" : member ? memberLabel(member) : "Atendente";
  return (
    <Select value={value || QUEUE} onValueChange={(v) => onChange(!v || v === QUEUE ? "" : String(v))} disabled={disabled}>
      <SelectTrigger
        size={compact ? "sm" : "default"}
        aria-label="Passar a conversa para"
        className={cn(
          compact ? cn(IN_ROW_TRIGGER, "max-w-36") : "w-full"
        )}
      >
        <SelectValue>{label}</SelectValue>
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
  );
}

const LIMITS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20];

/** Replies the agent sends per conversation before handing it over (1-20). */
export function ReplyLimitSelect({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const options = LIMITS.includes(value) ? LIMITS : [...LIMITS, value].sort((a, b) => a - b);
  return (
    <Select value={String(value)} onValueChange={(v) => v && onChange(Number(v))} disabled={disabled}>
      <SelectTrigger
        size="sm"
        aria-label="Respostas por conversa"
        className={IN_ROW_TRIGGER}
      >
        <SelectValue>{value}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((n) => (
          <SelectItem key={n} value={String(n)}>
            {n}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Minutes, with 0 shown as `never`. */
function MinutesSelect({
  value,
  choices,
  never,
  label,
  onChange,
  disabled,
}: {
  value: number;
  choices: readonly number[];
  never: string;
  label: string;
  onChange: (minutes: number) => void;
  disabled?: boolean;
}) {
  const text = (m: number) => (m === 0 ? never : minutesLabel(m));
  const options = choices.includes(value) ? choices : [...choices, value].sort((a, b) => a - b);
  return (
    <Select value={String(value)} onValueChange={(v) => v != null && onChange(Number(v))} disabled={disabled}>
      <SelectTrigger size="sm" aria-label={label} className={IN_ROW_TRIGGER}>
        <SelectValue>{text(value)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((m) => (
          <SelectItem key={m} value={String(m)}>
            {text(m)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Transferências (migration 9036): the company's, for whichever AI answers
 * customers, so changing agents keeps them. Admins only (RLS).
 */
export function HandoffTimingGroup({ agentName, disabled }: { agentName: string; disabled?: boolean }) {
  const { profile, save } = useAssistant();
  const [saving, setSaving] = useState(false);
  const set = async (patch: Partial<AssistantProfile["handoff"]>) => {
    setSaving(true);
    try {
      await save({ handoff: { ...profile.handoff, ...patch } });
      toast.success("Salvo");
    } catch (err) {
      console.error("[aglabs/agent] handoff timing save failed", err);
      toast.error("Não foi possível salvar. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Group title="Transferências">
      <Row
        icon={AlarmClock}
        label="Lembrar a equipe"
        hint="Se ninguém da equipe responder o cliente depois de uma transferência, quem recebeu a conversa ganha um novo aviso, uma vez."
      >
        <MinutesSelect
          value={profile.handoff.reminderMinutes}
          choices={REMINDER_CHOICES}
          never="Não lembrar"
          label="Lembrar a equipe depois de"
          onChange={(m) => void set({ reminderMinutes: m })}
          disabled={disabled || saving}
        />
      </Row>
      <Row
        icon={Undo2}
        label="Retomada automática"
        hint={`${agentName} volta a atender quando o cliente escreve e ninguém da equipe mandou mensagem nesse tempo. Encerrar a conversa também devolve.`}
      >
        <MinutesSelect
          value={profile.handoff.autoResumeMinutes}
          choices={AUTO_RESUME_CHOICES}
          never="Nunca"
          label="Retomada automática depois de"
          onChange={(m) => void set({ autoResumeMinutes: m })}
          disabled={disabled || saving}
        />
      </Row>
    </Group>
  );
}
