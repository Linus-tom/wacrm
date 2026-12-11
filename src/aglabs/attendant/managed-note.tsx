"use client";

// AG LABS: Modo Avançado → Agentes de IA, when the company's customer
// service is a managed agent (Bia, Jasmim…). The native "Responder
// automaticamente" does not apply then (auto-reply.ts answers only through
// the managed agent), so the switch is shown off and locked with this note.
import Link from "next/link";
import { useAssistant } from "@/aglabs/assistant/context";

/** Managed agent's name, or null when the company uses the native agent. */
export function useManagedAgentName(): string | null {
  const { attendant } = useAssistant();
  return attendant.status === "managed" ? attendant.attendant.name : null;
}

export function ManagedAgentNote({ name }: { name: string }) {
  return (
    <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
      Quem responde os clientes é {name}. Pause ou retome em{" "}
      <Link href="/agente" className="underline underline-offset-2">
        Atendimento
      </Link>
      . A IA, as instruções e a base daqui seguem valendo para o Tom e as sugestões de resposta.
    </p>
  );
}
