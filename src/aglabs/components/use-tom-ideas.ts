"use client";

// AG LABS: Tom's ideas for the current company (tom-ideas.ts), shared by
// Início and Tom's chat so both offer the same things.
import { useMemo } from "react";
import { useAssistant } from "@/aglabs/assistant/context";
import { useAccountModules } from "@/aglabs/modules/use-modules";
import { tomIdeasFor, type TomIdea } from "@/aglabs/tom-ideas";

export function useTomIdeas(): TomIdea[] {
  const { attendant } = useAssistant();
  const modules = useAccountModules();
  // Until the managed agent is known, leave out what could silence it.
  const managedAgent = attendant.status !== "none";
  return useMemo(() => tomIdeasFor({ managedAgent, modules }), [managedAgent, modules]);
}
