"use client";

// AG LABS: full-screen conversation with the assistant, Rakazo style:
// one centered column, and the assistant's name opens a side panel to
// customize it (admins only).
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useAssistant } from "@/aglabs/assistant/context";
import { useAssistantChat } from "@/aglabs/assistant/chat";
import { AssistantAvatar } from "./assistant-avatar";
import { AssistantChat } from "./assistant-chat";
import { AssistantStudioPanel } from "./assistant-studio";

export function AssistantScreen() {
  const { canManageMembers } = useAuth();
  const { profile } = useAssistant();
  const { busy, setOpen } = useAssistantChat();
  const [studio, setStudio] = useState(false);

  // The floating panel stays closed while this screen shows the chat.
  useEffect(() => {
    setOpen(false);
    return () => setOpen(false);
  }, [setOpen, busy]);

  return (
    <div className="-m-4 flex h-[calc(100%+2rem)] min-h-0 sm:-m-6 sm:h-[calc(100%+3rem)]">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-3 sm:px-6">
          <button
            type="button"
            onClick={() => canManageMembers && setStudio((v) => !v)}
            disabled={!canManageMembers}
            title={canManageMembers ? "Personalizar" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-left",
              canManageMembers && "hover:bg-muted"
            )}
          >
            <AssistantAvatar size={30} state={busy ? "thinking" : "idle"} decorative />
            <span className="text-sm font-semibold text-foreground">{profile.name}</span>
          </button>
        </div>
        <div className="flex min-h-0 flex-1 justify-center px-4 pb-4 sm:px-6">
          <div className="flex min-h-0 w-full max-w-3xl flex-col">
            <AssistantChat variant="page" />
          </div>
        </div>
      </div>

      {studio && (
        <aside className="flex w-full max-w-sm shrink-0 flex-col border-l border-border bg-background">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-foreground">Personalizar</p>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setStudio(false)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <AssistantStudioPanel />
          </div>
        </aside>
      )}
    </div>
  );
}
