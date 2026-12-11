"use client";

// The company's managed agent (AG LABS) as the dashboard sees it.
import { useCallback, useEffect, useState } from "react";
import type { AttendantSummary } from "./config";
import { invalidateManagedAgentStatus } from "./reply-status";

export type AttendantState =
  | { status: "loading" }
  | { status: "none" }
  | { status: "managed"; attendant: AttendantSummary };

export function useAttendant() {
  const [state, setState] = useState<AttendantState>({ status: "loading" });

  useEffect(() => {
    let live = true;
    fetch("/api/aglabs/attendant", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ attendant: AttendantSummary | null }>) : null))
      .then((data) => {
        if (live) setState(data?.attendant ? { status: "managed", attendant: data.attendant } : { status: "none" });
      })
      // Unknown: fall back to the native agent page, as before this feature.
      .catch(() => live && setState({ status: "none" }));
    return () => {
      live = false;
    };
  }, []);

  /** Saves settings the company may change; returns the error message when it fails. */
  const update = useCallback(
    async (patch: { paused?: boolean; autoResumeMinutes?: number; handoffReminderMinutes?: number }): Promise<string | null> => {
      const res = await fetch("/api/aglabs/attendant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => null)) as { attendant?: AttendantSummary; error?: string } | null;
      if (!res.ok || !data?.attendant) return data?.error ?? "Não foi possível salvar.";
      setState({ status: "managed", attendant: data.attendant });
      invalidateManagedAgentStatus();
      return null;
    },
    []
  );

  /** Pause or resume; returns the error message when it fails. */
  const setPaused = useCallback((paused: boolean) => update({ paused }), [update]);

  return { state, setPaused, update };
}
