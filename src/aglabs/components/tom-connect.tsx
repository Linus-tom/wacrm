"use client";

// AG LABS: Tom's AI connection, the same screen the customer-service agent
// shows as its first setup step. Used by Tom's screen while the company has
// no AI connected, and by /assistente/conectar.
import { useAuth } from "@/hooks/use-auth";
import { useAssistant } from "@/aglabs/assistant/context";
import type { AiConfigState } from "@/aglabs/agent/ai-config-client";
import { AiConnect } from "./ai-connect";
import { AssistantAvatar, AVATAR_HERO_SIZE } from "./assistant-avatar";

export function TomConnect({ onDone }: { onDone?: (config: AiConfigState) => void }) {
  const { accountId, canEditSettings } = useAuth();
  const { profile } = useAssistant();
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-6 py-6 sm:py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <AssistantAvatar size={AVATAR_HERO_SIZE} decorative />
        <h1 className="text-2xl font-semibold tracking-tight">Conectar a IA do {profile.name}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          {canEditSettings
            ? "A inteligência que eu vou usar: a sua assinatura do ChatGPT ou uma chave de API. Conectar aqui não liga as respostas automáticas."
            : "Peça a um administrador para conectar a IA da empresa."}
        </p>
      </div>
      {canEditSettings && accountId && <AiConnect key={accountId} onDone={onDone} />}
    </section>
  );
}
