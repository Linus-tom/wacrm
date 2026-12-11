"use client";

// AG LABS: the settings panel pieces shared by Tom and the customer-service
// agent (Rakazo style): a header with back and close, titled groups and
// compact rows that open a view or hold a control in place. Explanations go
// in a tooltip on the row's label, never in long captions.
import type { ComponentType, ReactNode } from "react";
import { ArrowLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Free-text fields (Sobre a empresa, instruções): start small and grow
 *  with the text up to a limit, then scroll. Same in every screen. */
export const COMPACT_TEXTAREA = "min-h-24 max-h-72 shrink-0 resize-none";

export function PanelHeader({ title, onBack, onClose }: { title: string; onBack?: () => void; onClose: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-2">
      {onBack && (
        <button
          type="button"
          aria-label="Voltar"
          onClick={onBack}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
        </button>
      )}
      <p className={cn("flex-1 text-sm font-semibold text-foreground", !onBack && "px-2")}>{title}</p>
      <button
        type="button"
        aria-label="Fechar"
        onClick={onClose}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

export function Group({ title, caption, children }: { title: string; caption?: string; children: ReactNode }) {
  return (
    <section className="mt-3 flex flex-col gap-1.5">
      <h3 className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{title}</h3>
      {children}
      {caption && <p className="px-1 text-[11px] leading-snug text-muted-foreground">{caption}</p>}
    </section>
  );
}

export function Row({
  icon: Icon,
  label,
  value,
  hint,
  onClick,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value?: string;
  /** Shown on hover or focus of the label (rows that hold a control). */
  hint?: string;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const labelCls = "min-w-0 flex-1 truncate text-left text-sm font-medium text-foreground";
  const body = (
    <>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      {hint && !onClick ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                tabIndex={0}
                className={cn(labelCls, "cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50")}
              />
            }
          >
            {label}
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-64 text-left leading-snug">
            {hint}
          </TooltipContent>
        </Tooltip>
      ) : (
        <span className={labelCls}>{label}</span>
      )}
      {children ?? (
        <>
          {value && <span className="max-w-32 truncate text-xs text-muted-foreground">{value}</span>}
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </>
      )}
    </>
  );
  const cls = "flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-1.5 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "transition-colors hover:bg-muted/60")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
