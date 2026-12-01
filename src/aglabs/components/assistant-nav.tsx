"use client";

// AG LABS: the assistant's row at the foot of the Modo Assistente sidebar,
// just above the user menu: its avatar and name, opening /assistente.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useAssistant } from "@/aglabs/assistant/context";
import { AssistantAvatar } from "./assistant-avatar";

export function AssistantNavLink({ onNavigate }: { onNavigate?: () => void }) {
  const { profile } = useAssistant();
  const active = usePathname().startsWith("/assistente");
  return (
    <Link
      href="/assistente"
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "aglabs-avatar-host flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium transition-colors",
        active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
      )}
    >
      <AssistantAvatar size={28} decorative />
      <span className="truncate">{profile.name}</span>
    </Link>
  );
}
