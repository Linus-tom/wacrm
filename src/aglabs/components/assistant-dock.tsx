"use client";

// AG LABS: the assistant follows the user across screens as a floating
// button that opens a side panel with the conversation (#38, #39).
import { useState } from "react";
import { usePathname } from "next/navigation";
import { Pencil, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useUiMode } from "@/aglabs/ui-mode";
import { useAssistant } from "@/aglabs/assistant/context";
import { useAssistantChat } from "@/aglabs/assistant/chat";
import { AssistantAvatar } from "./assistant-avatar";
import { AssistantChat } from "./assistant-chat";
import { AssistantStudioDialog } from "./assistant-studio";
import { ONBOARDING_PATH } from "./onboarding-gate";

export function AssistantDock() {
  const { uiMode } = useUiMode();
  const pathname = usePathname();
  const { canManageMembers } = useAuth();
  const { profile } = useAssistant();
  const { open, setOpen, busy } = useAssistantChat();
  const [studio, setStudio] = useState(false);

  // Not over the characters' own screens: their chats and side panels
  // use that corner.
  if (uiMode !== "assistente" || pathname === ONBOARDING_PATH || pathname.startsWith("/assistente") || pathname === "/agente") {
    return null;
  }
  const onHome = pathname === "/inicio";

  return (
    <>
      {open && (
        <aside
          aria-label={`Conversa com ${profile.name}`}
          className="fixed right-4 bottom-4 z-50 flex h-[min(40rem,calc(100vh-2rem))] w-[min(26rem,calc(100vw-2rem))] flex-col rounded-2xl border border-border bg-popover p-4 shadow-xl"
        >
          <div className="flex items-center gap-3 border-b border-border pb-3">
            <AssistantAvatar size={36} state={busy ? "thinking" : "idle"} decorative />
            <div className="flex-1">
              <p className="text-sm font-semibold text-foreground">{profile.name}</p>
              <p className="text-xs text-muted-foreground">Seu assistente no CRM</p>
            </div>
            {canManageMembers && (
              <button
                type="button"
                aria-label="Personalizar assistente"
                title="Personalizar"
                onClick={() => setStudio(true)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Pencil className="size-4" />
              </button>
            )}
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <AssistantChat onNavigate={() => setOpen(false)} />
        </aside>
      )}
      {!open && !onHome && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Falar com ${profile.name}`}
          className="fixed right-5 bottom-5 z-50 rounded-[28px] shadow-lg transition-transform hover:scale-105"
        >
          <AssistantAvatar size={56} state={busy ? "thinking" : "idle"} decorative />
        </button>
      )}
      <AssistantStudioDialog open={studio} onOpenChange={setStudio} />
    </>
  );
}
