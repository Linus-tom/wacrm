"use client";

// AG LABS: the conversation header control for the AI that answers on its
// own (native AI or managed agent). Replaces upstream's AiThreadBanner strip
// between the messages and the composer: one compact button beside status
// and assignee, with the explanation in a tooltip.
//   - AI active here → [Assumir]: pauses the AI here and assigns to me.
//   - AI paused here → [Retomar IA]: hands the conversation back.
// Same endpoint and rules as the upstream banner (/api/ai/autoreply).
import { useCallback, useEffect, useState } from "react";
import { Hand, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useAssistant } from "@/aglabs/assistant/context";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fetchAutoReplyInfo, type AutoReplyInfo } from "./reply-status";
import { minutesLabel } from "./labels";

interface Props {
  conversationId: string;
  /** `conversations.ai_autoreply_disabled`: AI paused on this thread. */
  disabled: boolean;
  /** `conversations.ai_handoff_summary`: note left on handoff. */
  handoffSummary?: string | null;
  assignedAgentId?: string | null;
  currentUserId?: string | null;
  onChange?: (patch: { ai_autoreply_disabled: boolean; assigned_agent_id?: string | null }) => void;
}

/** Tooltip text for each state. Exported for tests. */
// Neutral wording: the name is the company's (Atendimento, Bia, Jasmim…).
export function toggleHint(args: {
  paused: boolean;
  agentName: string;
  autoResumeMinutes: number;
  handoffSummary?: string | null;
}): string {
  const who = args.agentName;
  if (!args.paused) {
    return `${who} está atendendo esta conversa. Assumir pausa a IA aqui e passa a conversa para você.`;
  }
  const parts = [`${who} em pausa nesta conversa.`];
  const note = args.handoffSummary?.trim();
  if (note) parts.push(note.length > 220 ? `${note.slice(0, 219)}…` : note);
  if (args.autoResumeMinutes) {
    parts.push(`Volta a atender se a equipe ficar ${minutesLabel(args.autoResumeMinutes)} sem escrever e o cliente mandar mensagem.`);
  }
  parts.push("Retomar IA devolve a conversa agora.");
  return parts.join(" ");
}

export function AiReplyToggle({
  conversationId,
  disabled,
  handoffSummary,
  assignedAgentId,
  currentUserId,
  onChange,
}: Props) {
  const { accountId } = useAuth();
  const { agentName, profile } = useAssistant();
  const [info, setInfo] = useState<AutoReplyInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(disabled);
  useEffect(() => setPaused(disabled), [conversationId, disabled]);

  useEffect(() => {
    if (!accountId) return;
    let alive = true;
    fetchAutoReplyInfo(accountId).then((s) => alive && setInfo(s));
    return () => {
      alive = false;
    };
  }, [accountId]);

  const toggle = useCallback(
    async (pause: boolean) => {
      setBusy(true);
      try {
        const res = await fetch(`/api/ai/autoreply/${conversationId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paused: pause, assign_to_me: pause }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          toast.error(j?.error ?? "Não foi possível atualizar a IA desta conversa.");
          return;
        }
        setPaused(pause);
        onChange?.({
          ai_autoreply_disabled: pause,
          ...(pause ? (currentUserId ? { assigned_agent_id: currentUserId } : {}) : { assigned_agent_id: null }),
        });
        toast.success(pause ? "Você assumiu esta conversa." : `${info?.agentName ?? agentName} voltou a atender aqui.`);
      } catch {
        toast.error("Não foi possível conectar ao servidor.");
      } finally {
        setBusy(false);
      }
    },
    [conversationId, currentUserId, info?.agentName, agentName, onChange]
  );

  if (!info?.autoReplyOn) return null;
  // Active, but a person already owns it: the AI will not answer here.
  if (!paused && assignedAgentId) return null;

  const hint = toggleHint({
    paused,
    agentName: info.agentName ?? agentName,
    autoResumeMinutes: profile.handoff.autoResumeMinutes,
    handoffSummary,
  });
  const label = paused ? "Retomar IA" : "Assumir";
  const Icon = busy ? Loader2 : paused ? Undo2 : Hand;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={() => void toggle(!paused)}
            disabled={busy}
            aria-label={`${label}. ${hint}`}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors disabled:opacity-60",
              paused
                ? "border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                : "border-border bg-card text-foreground hover:bg-muted"
            )}
          />
        }
      >
        <span
          aria-hidden="true"
          className={cn("size-1.5 rounded-full", paused ? "bg-amber-500" : "bg-emerald-500")}
        />
        <Icon className={cn("size-3.5", busy && "animate-spin")} aria-hidden="true" />
        <span className="hidden sm:inline">{label}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-72 text-left leading-snug">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}
