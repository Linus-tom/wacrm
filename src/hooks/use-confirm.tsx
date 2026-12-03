"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLastDefined } from "@/hooks/use-last-defined";

interface ConfirmOptions {
  title: string;
  description?: string;
  /** Defaults to "Excluir" when destructive, "Confirmar" otherwise. */
  confirmLabel?: string;
  destructive?: boolean;
}

/**
 * AG LABS: the app's own confirmation dialog in place of the browser's
 * `window.confirm`, which looked foreign, ignored the theme and blocked
 * the page. Render `dialog` once; `confirm()` resolves true or false.
 *
 * Focus follows the WAI-ARIA modal dialog pattern: a destructive question
 * opens on Cancelar, so a second Enter never deletes, and closing returns
 * focus to the control that asked when it is still on the page (there is
 * no Dialog.Trigger here, so Base UI cannot know it).
 */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const t = useTranslations("Confirm");
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const shown = useLastDefined(request);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    resolver.current?.(false);
    const active = typeof document === "undefined" ? null : document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setRequest(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setRequest(null);
  };

  const dialog = (
    <Dialog open={request !== null} onOpenChange={(open) => !open && close(false)}>
      <DialogContent
        className="sm:max-w-sm"
        initialFocus={request?.destructive ? cancelRef : confirmRef}
        finalFocus={() => (opener.current?.isConnected ? opener.current : true)}
      >
        <DialogHeader>
          <DialogTitle>{shown?.title}</DialogTitle>
          {shown?.description && <DialogDescription>{shown.description}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancelRef} variant="outline" onClick={() => close(false)}>
            {t("cancel")}
          </Button>
          <Button
            variant={shown?.destructive ? "destructive" : "default"}
            ref={confirmRef}
            onClick={() => close(true)}
          >
            {shown?.confirmLabel ?? (shown?.destructive ? t("delete") : t("confirm"))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return [confirm, dialog];
}

/** 'Excluir "X"? Não é possível desfazer.' → title and description. */
export function splitQuestion(message: string): { title: string; description?: string } {
  const i = message.indexOf("? ");
  if (i < 0) return { title: message };
  return { title: message.slice(0, i + 1), description: message.slice(i + 2).trim() || undefined };
}
