"use client";

// The company's managed agent (AG LABS) as the dashboard sees it. Read once
// per session by the AssistantProvider; pausing it updates that copy, so the
// sidebar, the inbox and the agent page agree.
import { useCallback } from "react";
import { useAssistant, type AttendantState } from "@/aglabs/assistant/context";
import type { AttendantSummary } from "./config";
import { invalidateManagedAgentStatus } from "./reply-status";

export type { AttendantState };

export function useAttendant() {
  const { attendant: state, setAttendant } = useAssistant();

  /** Pause or resume; returns the error message when it fails. */
  const setPaused = useCallback(
    async (paused: boolean): Promise<string | null> => {
      const res = await fetch("/api/aglabs/attendant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused }),
      });
      const data = (await res.json().catch(() => null)) as { attendant?: AttendantSummary; error?: string } | null;
      if (!res.ok || !data?.attendant) return data?.error ?? "Não foi possível salvar.";
      setAttendant(data.attendant);
      invalidateManagedAgentStatus();
      return null;
    },
    [setAttendant]
  );

  return { state, setPaused };
}
