'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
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
import { AssistantAvatar, ASSISTANT_DEFAULTS } from './assistant-avatar';

export function AssistantDock() {
  const { uiMode } = useUiMode();
  const pathname = usePathname();
  if (uiMode !== 'assistente' || pathname === '/inicio') return null;
  return <AssistantPanel />;
}

function AssistantPanel() {
  const [open, setOpen] = useState(false);
  const canSend = useCan('send-messages');
  const canEditSettings = useCan('edit-settings');
  const tasks = TASKS.filter((task) => {
    if (task.permission === 'send-messages') return canSend;
    if (task.permission === 'edit-settings') return canEditSettings;
    return true;
  });
  const name = ASSISTANT_DEFAULTS.name;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" className="size-10 rounded-lg p-0" />}
        aria-label={`Abrir painel de ${name}`}
      >
        <AssistantAvatar size={32} />
      </SheetTrigger>
      <SheetContent className="h-dvh max-w-md gap-0 overflow-y-auto motion-reduce:transition-none data-[side=right]:w-full sm:max-w-md">
        <SheetHeader className="flex-row items-center gap-3 border-b pr-14">
          <AssistantAvatar size={40} />
          <div className="min-w-0">
            <SheetTitle className="break-words">{name}</SheetTitle>
            <SheetDescription>Atalhos do CRM</SheetDescription>
          </div>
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
      </SheetContent>
    </Sheet>
  );
}
