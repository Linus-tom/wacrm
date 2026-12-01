"use client";

// AG LABS: the assistant conversation (#38). One conversation per person
// and account, kept in this browser; "Nova conversa" starts over. Only
// the last turns go to the model. Proposed actions run only when the
// person confirms them, through the app's own API routes.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import {
  automationRequest,
  quickReplyRequest,
  templateRequest,
  type AssistantAction,
  type ChatTurn,
} from "./protocol";

export type ActionStatus = "pending" | "running" | "done" | "dismissed";

export interface ChatAction {
  action: AssistantAction;
  status: ActionStatus;
  /** When the card was proposed; repeats only look for items after it. */
  proposedAt: string;
  /** Where the created item can be reviewed. */
  href?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: ChatAction[];
  error?: boolean;
}

interface ChatContextValue {
  messages: ChatMessage[];
  busy: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  send: (text: string) => Promise<void>;
  confirm: (messageId: string, index: number) => Promise<void>;
  dismiss: (messageId: string, index: number) => void;
  reset: () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

const MAX_STORED = 60;
const TURNS_SENT = 16;

function newId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** What the model sees of its own earlier answer, cards included. */
function turnText(m: ChatMessage): string {
  if (m.role === "user" || !m.actions?.length) return m.content;
  const notes = m.actions.map(({ action, status }) => {
    const what =
      action.kind === "automation"
        ? `automação "${action.name}"`
        : action.kind === "template"
          ? `modelo "${action.name}"`
          : action.kind === "quick_reply"
            ? `resposta rápida "${action.title}"`
            : `link ${action.href}`;
    const state = status === "done" ? "confirmado" : status === "dismissed" ? "descartado" : "aguardando confirmação";
    return `[${what}: ${state}]`;
  });
  return `${m.content}\n${notes.join("\n")}`;
}

const KINDS = new Set(["quick_reply", "template", "automation", "open"]);
const STATUSES = new Set<ActionStatus>(["pending", "running", "done", "dismissed"]);

/**
 * The conversation saved in this browser, validated. Anything that is not
 * a list of well-formed messages is dropped instead of breaking the panel.
 * A card left "running" by a closed tab goes back to pending; confirming
 * it again first checks whether the item was already created.
 */
export function restoreMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMessage[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const r = m as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.content !== "string") continue;
    if (r.role !== "user" && r.role !== "assistant") continue;
    const actions = Array.isArray(r.actions)
      ? (r.actions as unknown[]).flatMap((a): ChatAction[] => {
          const x = a as Record<string, unknown> | null;
          const action = x?.action as Record<string, unknown> | undefined;
          if (!x || !action || !KINDS.has(String(action.kind))) return [];
          const status = STATUSES.has(x.status as ActionStatus) ? (x.status as ActionStatus) : "pending";
          return [
            {
              action: action as unknown as AssistantAction,
              status: status === "running" ? "pending" : status,
              proposedAt: typeof x.proposedAt === "string" ? x.proposedAt : new Date(0).toISOString(),
              href: typeof x.href === "string" ? x.href : undefined,
            },
          ];
        })
      : undefined;
    out.push({ id: r.id, role: r.role, content: r.content, actions, error: r.error === true });
  }
  return out;
}

const SKEW_MS = 2 * 60_000;

/** The item a confirmation already created, if any (guards repeats). */
async function findExisting(action: AssistantAction, proposedAt: string): Promise<string | null> {
  const since = new Date(new Date(proposedAt).getTime() - SKEW_MS).toISOString();
  const db = createClient();
  switch (action.kind) {
    case "quick_reply": {
      const { data } = await db
        .from("quick_replies")
        .select("id")
        .eq("title", action.title)
        .gte("created_at", since)
        .limit(1);
      return data?.length ? "/settings?tab=quick-replies" : null;
    }
    case "template": {
      const { data } = await db
        .from("message_templates")
        .select("id")
        .eq("name", action.name)
        .gte("created_at", since)
        .limit(1);
      return data?.length ? "/settings?tab=templates" : null;
    }
    case "automation": {
      const { data } = await db
        .from("automations")
        .select("id")
        .eq("name", action.name)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1);
      const id = data?.[0]?.id as string | undefined;
      return id ? `/automations/${id}/edit` : null;
    }
    case "open":
      return null;
  }
}

async function runAction(action: AssistantAction): Promise<string | undefined> {
  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : "Falhou");
    return data;
  };
  switch (action.kind) {
    case "quick_reply":
      await post("/api/quick-replies", quickReplyRequest(action));
      return "/settings?tab=quick-replies";
    case "template":
      // Only offered for WhatsApp by QR code, where saving has no effect
      // outside the CRM. With the official API the card opens the editor.
      await post("/api/whatsapp/templates/submit", templateRequest(action));
      return "/settings?tab=templates";
    case "automation": {
      const data = await post("/api/automations", automationRequest(action));
      const id = data?.automation?.id;
      return id ? `/automations/${id}/edit` : "/automations";
    }
    case "open":
      return action.href;
  }
}

const DONE_TOAST: Record<AssistantAction["kind"], string | null> = {
  quick_reply: "Resposta rápida salva para a equipe.",
  template: "Modelo salvo e pronto para usar.",
  automation: "Automação criada desligada. Revise e ative no editor.",
  open: null,
};

export function AssistantChatProvider({ children }: { children: ReactNode }) {
  const { accountId, user } = useAuth();
  const key = accountId && user?.id ? `aglabs-assistant-chat:${accountId}:${user.id}` : null;
  const [store, setStore] = useState<{ key: string | null; messages: ChatMessage[] }>({
    key: null,
    messages: [],
  });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const messagesRef = useRef<ChatMessage[]>([]);

  // Load this person's conversation once the account is known.
  useEffect(() => {
    if (!key) return;
    let saved: ChatMessage[] = [];
    try {
      saved = restoreMessages(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      saved = [];
    }
    setStore({ key, messages: saved });
  }, [key]);

  const messages = useMemo(() => (store.key === key ? store.messages : []), [store, key]);
  messagesRef.current = messages;

  const update = useCallback(
    (fn: (prev: ChatMessage[]) => ChatMessage[]) => {
      setStore((prev) => {
        const next = fn(prev.key === key ? prev.messages : []).slice(-MAX_STORED);
        if (key) {
          try {
            localStorage.setItem(key, JSON.stringify(next));
          } catch {
            // storage full or blocked: keep it in memory
          }
        }
        return { key, messages: next };
      });
    },
    [key]
  );

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || busy) return;
      const userMsg: ChatMessage = { id: newId(), role: "user", content };
      const history = [...messagesRef.current.filter((m) => !m.error), userMsg];
      update((prev) => [...prev, userMsg]);
      setOpen(true);
      setBusy(true);
      try {
        const turns: ChatTurn[] = history.slice(-TURNS_SENT).map((m) => ({ role: m.role, content: turnText(m) }));
        const res = await fetch("/api/aglabs/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: turns }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && data?.error === "ai_not_configured") {
          update((prev) => [
            ...prev,
            {
              id: newId(),
              role: "assistant",
              error: true,
              content:
                "Para eu funcionar, preciso de uma IA conectada. Um administrador configura isso em Agentes de IA → Configuração, com a chave da OpenAI, da Anthropic ou de um provedor compatível (como o OpenRouter).",
              actions: [
                {
                  action: { kind: "open", href: "/agents", label: "Abrir Agentes de IA" },
                  status: "pending",
                  proposedAt: new Date().toISOString(),
                },
              ],
            },
          ]);
          return;
        }
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        update((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            content: String(data.reply ?? ""),
            actions: Array.isArray(data.actions)
              ? (data.actions as AssistantAction[]).map((action) => ({
                  action,
                  status: "pending" as const,
                  proposedAt: new Date().toISOString(),
                }))
              : [],
          },
        ]);
      } catch (err) {
        console.error("[aglabs/assistant] request failed", err);
        update((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            error: true,
            content: "Não consegui responder agora. Tente de novo em instantes.",
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy, update]
  );

  const setActionStatus = useCallback(
    (messageId: string, index: number, patch: Partial<ChatAction>) =>
      update((prev) =>
        prev.map((m) =>
          m.id === messageId && m.actions
            ? { ...m, actions: m.actions.map((a, i) => (i === index ? { ...a, ...patch } : a)) }
            : m
        )
      ),
    [update]
  );

  const confirm = useCallback(
    async (messageId: string, index: number) => {
      const item = messagesRef.current.find((m) => m.id === messageId)?.actions?.[index];
      if (!item || item.status !== "pending") return;
      setActionStatus(messageId, index, { status: "running" });
      try {
        // A repeat (lost response, reopened tab) finds the first save.
        const existing = await findExisting(item.action, item.proposedAt).catch(() => null);
        const href = existing ?? (await runAction(item.action));
        setActionStatus(messageId, index, { status: "done", href });
        const msg = DONE_TOAST[item.action.kind];
        if (msg) toast.success(msg);
      } catch (err) {
        const existing = await findExisting(item.action, item.proposedAt).catch(() => null);
        if (existing) {
          setActionStatus(messageId, index, { status: "done", href: existing });
          return;
        }
        setActionStatus(messageId, index, { status: "pending" });
        toast.error(`Não deu certo: ${err instanceof Error ? err.message : "erro desconhecido"}`);
      }
    },
    [setActionStatus]
  );

  const dismiss = useCallback(
    (messageId: string, index: number) => setActionStatus(messageId, index, { status: "dismissed" }),
    [setActionStatus]
  );

  const reset = useCallback(() => update(() => []), [update]);

  const value = useMemo<ChatContextValue>(
    () => ({ messages, busy, open, setOpen, send, confirm, dismiss, reset }),
    [messages, busy, open, send, confirm, dismiss, reset]
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useAssistantChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useAssistantChat outside AssistantChatProvider");
  return ctx;
}
