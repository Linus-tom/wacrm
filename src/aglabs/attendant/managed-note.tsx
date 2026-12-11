"use client";

// AG LABS: Modo Avançado → Agentes de IA, when the company's customer
// service is a managed agent (Bia, Jasmim…). The native "Responder
// automaticamente" does not apply then (auto-reply.ts answers only through
// the managed agent), so the switch is shown off and locked with this note.
import { useEffect, useState } from "react";
import Link from "next/link";

/** Managed agent's name, or null when the company uses the native agent. */
export function useManagedAgentName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/aglabs/attendant", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ attendant?: { name?: string } | null }>) : null))
      .then((d) => live && setName(d?.attendant?.name ?? null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return name;
}

export function ManagedAgentNote({ name }: { name: string }) {
  return (
    <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
      O atendimento automático desta empresa é feito por {name}, agente da AG LABS. Pause ou retome {name} em{" "}
      <Link href="/agente" className="underline underline-offset-2">
        Atendimento
      </Link>
      . A conexão de IA, as instruções e a base de conhecimento daqui continuam valendo para o Tom e para as sugestões de
      resposta.
    </p>
  );
}
