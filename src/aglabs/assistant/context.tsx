"use client";

// AG LABS: the account's assistant (look + onboarding answers), the
// customer-service agent's look and the company's Transferências, read once
// per session from aglabs_assistant (migrations 9003, 9012, 9036), plus the
// managed agent (Bia, Jasmim…) when the company has one. Every screen that
// shows either character, or names who answers customers, reads it here.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_AGENT_LOOK, DEFAULT_LOOK, normalizeLook, type AssistantLook } from "./look";
import { AGENT_TOOLS, normalizeAgentTools, type AgentTool } from "@/aglabs/agent/tools";
import type { AttendantSummary } from "@/aglabs/attendant/config";

/** Onboarding steps the admin went through (migration 9010). */
export type OnboardingStep = "empresa" | "whatsapp" | "ia";

export interface AssistantProfile extends AssistantLook {
  /** The customer-service agent's name and avatar (team-facing only). */
  agent: AssistantLook;
  businessSummary: string;
  goals: string[];
  onboardingCompletedAt: string | null;
  onboardingDone: OnboardingStep[];
  /** "internal": Tom applies notes and stage moves himself (#47, migration 9016). */
  autonomy: "ask" | "internal";
  autoSend: boolean;
  autoCloseDeal: boolean;
  /** What the customer-service agent records in the CRM after its turn (migration 9019). */
  agentTools: AgentTool[];
  /** Transferências (migration 9036), for whichever AI answers customers. */
  handoff: { autoResumeMinutes: number; reminderMinutes: number };
}

/** The managed agent (AG LABS) or none: then the native agent answers. */
export type AttendantState =
  | { status: "loading" }
  | { status: "none" }
  | { status: "managed"; attendant: AttendantSummary };

interface AssistantContextValue {
  profile: AssistantProfile;
  /** False until the row was read (or found missing). */
  loaded: boolean;
  /** True when the row exists in the database. */
  exists: boolean;
  /** Saves part of the profile (admins and owners only). */
  save: (patch: Partial<AssistantProfile>) => Promise<void>;
  attendant: AttendantState;
  /** Replaces the managed agent's summary after the dashboard changed it. */
  setAttendant: (attendant: AttendantSummary) => void;
  /** Who answers customers, as the team sees it: the managed agent's name,
   *  else the native agent's ("Atendimento" by default). */
  agentName: string;
}

const DEFAULT_PROFILE: AssistantProfile = {
  ...DEFAULT_LOOK,
  agent: DEFAULT_AGENT_LOOK,
  businessSummary: "",
  goals: [],
  onboardingCompletedAt: null,
  onboardingDone: [],
  autonomy: "internal",
  autoSend: false,
  autoCloseDeal: false,
  agentTools: [...AGENT_TOOLS],
  handoff: { autoResumeMinutes: 60, reminderMinutes: 15 },
};

const AssistantContext = createContext<AssistantContextValue>({
  profile: DEFAULT_PROFILE,
  loaded: false,
  exists: false,
  save: async () => {},
  attendant: { status: "loading" },
  setAttendant: () => {},
  agentName: DEFAULT_AGENT_LOOK.name,
});

interface Row {
  name: string;
  shape: string;
  eyes: string;
  color: string;
  finish: string | null;
  agent_name: string | null;
  agent_shape: string | null;
  agent_eyes: string | null;
  agent_color: string | null;
  agent_finish: string | null;
  business_summary: string | null;
  goals: string[] | null;
  onboarding_completed_at: string | null;
  onboarding_done: string[] | null;
  autonomy: string | null;
  auto_send: boolean;
  auto_close_deal: boolean;
  agent_tools: string[] | null;
  handoff_auto_resume_minutes: number | null;
  handoff_reminder_minutes: number | null;
}

const STEPS: readonly string[] = ["empresa", "whatsapp", "ia"];
// One literal, so supabase-js can type the selected row.
const COLUMNS =
  "name, shape, eyes, color, finish, agent_name, agent_shape, agent_eyes, agent_color, agent_finish, business_summary, goals, onboarding_completed_at, onboarding_done, autonomy, auto_send, auto_close_deal, agent_tools, handoff_auto_resume_minutes, handoff_reminder_minutes";

function fromRow(row: Row): AssistantProfile {
  return {
    ...normalizeLook(row),
    agent: normalizeLook(
      { name: row.agent_name, shape: row.agent_shape, eyes: row.agent_eyes, color: row.agent_color, finish: row.agent_finish },
      DEFAULT_AGENT_LOOK
    ),
    businessSummary: row.business_summary ?? "",
    goals: row.goals ?? [],
    onboardingCompletedAt: row.onboarding_completed_at,
    onboardingDone: (row.onboarding_done ?? []).filter((s): s is OnboardingStep => STEPS.includes(s)),
    autoSend: row.auto_send === true,
    autoCloseDeal: row.auto_close_deal === true,
    autonomy: row.autonomy === "ask" ? "ask" : "internal",
    agentTools: normalizeAgentTools(row.agent_tools ?? undefined),
    handoff: {
      autoResumeMinutes: row.handoff_auto_resume_minutes ?? DEFAULT_PROFILE.handoff.autoResumeMinutes,
      reminderMinutes: row.handoff_reminder_minutes ?? DEFAULT_PROFILE.handoff.reminderMinutes,
    },
  };
}

function toRow(patch: Partial<AssistantProfile>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.shape !== undefined) row.shape = patch.shape;
  if (patch.eyes !== undefined) row.eyes = patch.eyes;
  if (patch.color !== undefined) row.color = patch.color;
  if (patch.finish !== undefined) row.finish = patch.finish;
  if (patch.agent !== undefined) {
    row.agent_name = patch.agent.name;
    row.agent_shape = patch.agent.shape;
    row.agent_eyes = patch.agent.eyes;
    row.agent_color = patch.agent.color;
    row.agent_finish = patch.agent.finish;
  }
  if (patch.businessSummary !== undefined) row.business_summary = patch.businessSummary || null;
  if (patch.goals !== undefined) row.goals = patch.goals;
  if (patch.onboardingCompletedAt !== undefined) row.onboarding_completed_at = patch.onboardingCompletedAt;
  if (patch.onboardingDone !== undefined) row.onboarding_done = patch.onboardingDone;
  if (patch.autoSend !== undefined) row.auto_send = patch.autoSend;
  if (patch.autoCloseDeal !== undefined) row.auto_close_deal = patch.autoCloseDeal;
  if (patch.autonomy !== undefined) row.autonomy = patch.autonomy;
  if (patch.agentTools !== undefined) row.agent_tools = patch.agentTools;
  if (patch.handoff !== undefined) {
    row.handoff_auto_resume_minutes = patch.handoff.autoResumeMinutes;
    row.handoff_reminder_minutes = patch.handoff.reminderMinutes;
  }
  return row;
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const { accountId } = useAuth();
  const [state, setState] = useState<{
    accountId: string | null;
    profile: AssistantProfile;
    exists: boolean;
  } | null>(null);

  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await createClient()
        .from("aglabs_assistant")
        .select(COLUMNS)
        .eq("account_id", accountId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        // Without the row the app still works with the default look; the
        // onboarding stays hidden so a read error never blocks anyone.
        console.error("[aglabs/assistant] Could not load the assistant", error);
        setState({
          accountId,
          profile: { ...DEFAULT_PROFILE, onboardingCompletedAt: "unknown" },
          exists: false,
        });
        return;
      }
      setState({
        accountId,
        profile: data ? fromRow(data as Row) : DEFAULT_PROFILE,
        exists: Boolean(data),
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  // The managed agent, once per account. Unknown (error) counts as none:
  // the native agent's screens, as before this feature.
  const [attendant, setAttendantState] = useState<{ accountId: string; state: AttendantState } | null>(null);
  useEffect(() => {
    if (!accountId) return;
    let live = true;
    fetch("/api/aglabs/attendant", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ attendant: AttendantSummary | null }>) : null))
      .then((data) => {
        if (!live) return;
        setAttendantState({
          accountId,
          state: data?.attendant ? { status: "managed", attendant: data.attendant } : { status: "none" },
        });
      })
      .catch(() => live && setAttendantState({ accountId, state: { status: "none" } }));
    return () => {
      live = false;
    };
  }, [accountId]);
  const setAttendant = useCallback(
    (next: AttendantSummary) => {
      if (accountId) setAttendantState({ accountId, state: { status: "managed", attendant: next } });
    },
    [accountId]
  );

  const save = useCallback(
    async (patch: Partial<AssistantProfile>) => {
      if (!accountId) throw new Error("No account");
      const { data, error } = await createClient()
        .from("aglabs_assistant")
        .upsert({ account_id: accountId, ...toRow(patch) }, { onConflict: "account_id" })
        .select(COLUMNS)
        .single();
      if (error) throw error;
      setState({ accountId, profile: fromRow(data as Row), exists: true });
    },
    [accountId]
  );

  const value = useMemo<AssistantContextValue>(() => {
    const current = state && state.accountId === accountId ? state : null;
    const profile = current?.profile ?? DEFAULT_PROFILE;
    const managed: AttendantState =
      attendant && attendant.accountId === accountId ? attendant.state : { status: "loading" };
    return {
      profile,
      loaded: Boolean(current),
      exists: current?.exists ?? false,
      save,
      attendant: managed,
      setAttendant,
      agentName: managed.status === "managed" ? managed.attendant.name : profile.agent.name,
    };
  }, [state, accountId, save, attendant, setAttendant]);

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useAssistant(): AssistantContextValue {
  return useContext(AssistantContext);
}
