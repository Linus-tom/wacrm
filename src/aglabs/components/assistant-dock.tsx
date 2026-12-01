'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, Pencil } from 'lucide-react';
import { useAssistant } from '@/aglabs/assistant/context';
import { useUiMode } from '@/aglabs/ui-mode';
import { TASKS } from '@/aglabs/tasks';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useCan } from '@/hooks/use-can';
import { AssistantAvatar } from './assistant-avatar';
import { AssistantStudioDialog } from './assistant-studio';
import { ONBOARDING_PATH } from './onboarding-gate';

export function AssistantDock() {
  const { uiMode } = useUiMode();
  const pathname = usePathname();
  if (
    uiMode !== 'assistente' ||
    pathname === '/inicio' ||
    pathname === ONBOARDING_PATH
  ) {
    return null;
  }
  return <AssistantPanel />;
}

function AssistantPanel() {
  const [open, setOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const {
    profile: { name },
  } = useAssistant();
  const canSend = useCan('send-messages');
  const canEditSettings = useCan('edit-settings');
  const tasks = TASKS.filter((task) => {
    if (task.permission === 'send-messages') return canSend;
    if (task.permission === 'edit-settings') return canEditSettings;
    return true;
  });

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" className="size-10 rounded-lg p-0" />}
        aria-label={`Abrir painel de ${name}`}
      >
        <AssistantAvatar size={32} decorative />
      </SheetTrigger>
      <SheetContent className="h-dvh max-w-md gap-0 overflow-y-auto data-[side=right]:w-full motion-reduce:transition-none sm:max-w-md">
        <SheetHeader className="flex-row items-center gap-3 border-b pr-14">
          <AssistantAvatar size={40} decorative />
          <div className="min-w-0">
            <SheetTitle className="break-words">{name}</SheetTitle>
            <SheetDescription>Atalhos do CRM</SheetDescription>
          </div>
          {canEditSettings && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Personalizar assistente"
              className="ml-auto"
              onClick={() => setStudioOpen(true)}
            >
              <Pencil aria-hidden="true" />
            </Button>
          )}
        </SheetHeader>
        {/* The conversation in #38 will render in this panel. */}
        <ul className="space-y-1.5 p-4">
          {tasks.map(({ href, title, description, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onNavigate={() => setOpen(false)}
                prefetch={false}
                className="group hover:bg-muted focus-visible:outline-ring flex items-center gap-3 rounded-lg px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <Icon
                  className="text-primary size-5 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{title}</span>
                  <span className="text-muted-foreground block text-sm">
                    {description}
                  </span>
                </span>
                <ArrowRight
                  className="text-muted-foreground group-hover:text-primary size-4 shrink-0"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
        {canEditSettings && (
          <AssistantStudioDialog
            open={studioOpen}
            onOpenChange={setStudioOpen}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
