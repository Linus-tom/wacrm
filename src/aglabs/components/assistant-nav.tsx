"use client";

// AG LABS: the assistant's row in the Modo Assistente sidebar.
import { useAssistant } from "@/aglabs/assistant/context";
import { AssistantAvatar } from "./assistant-avatar";

export function AssistantNavIcon() {
  return <AssistantAvatar size={18} decorative />;
}

export function AssistantNavName() {
  const { profile } = useAssistant();
  return <>{profile.name}</>;
}
