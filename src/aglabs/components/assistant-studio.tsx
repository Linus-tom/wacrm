"use client";

// AG LABS: the assistant studio (#35). Name, finish (Pelúcia/Plano),
// shape, eyes and color, with a live preview. Compact grid of tiles, in
// the spirit of the OpenBot and Rakazo avatar pickers. Used in the
// onboarding, in the assistant page's side panel and in a dialog.
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAssistant } from "@/aglabs/assistant/context";
import {
  COLORS,
  DEFAULT_LOOK,
  EYES,
  FINISHES,
  NAME_MAX,
  SHAPES,
  normalizeLook,
  type AssistantLook,
} from "@/aglabs/assistant/look";
import { AssistantAvatar } from "./assistant-avatar";

interface StudioProps {
  value: AssistantLook;
  onChange: (look: AssistantLook) => void;
  /** Hide the big preview when the screen already shows one. */
  hidePreview?: boolean;
}

export function AssistantStudio({ value, onChange, hidePreview }: StudioProps) {
  const set = (patch: Partial<AssistantLook>) => onChange({ ...value, ...patch });
  return (
    <div className="flex flex-col gap-5 text-left">
      {!hidePreview && (
        <div className="flex justify-center">
          <AssistantAvatar size={104} look={value} />
        </div>
      )}

      <Section title="Nome">
        <Input
          id="aglabs-assistant-name"
          aria-label="Nome do assistente"
          value={value.name}
          maxLength={NAME_MAX}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={DEFAULT_LOOK.name}
        />
      </Section>

      <Section
        title="Forma"
        aside={
          <div className="flex items-center gap-1">
            <div role="radiogroup" aria-label="Acabamento" className="flex rounded-lg bg-muted p-0.5">
              {FINISHES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={value.finish === f.id}
                  onClick={() => set({ finish: f.id })}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition",
                    value.finish === f.id
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              title="Redefinir"
              aria-label="Redefinir aparência"
              onClick={() => onChange({ ...DEFAULT_LOOK, name: value.name })}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-5 gap-1.5">
          {SHAPES.map((s) => (
            <Tile key={s.id} label={s.label} selected={value.shape === s.id} onClick={() => set({ shape: s.id })}>
              <AssistantAvatar size={56} fill decorative look={{ ...value, shape: s.id }} />
            </Tile>
          ))}
        </div>
      </Section>

      <Section title="Olhos">
        <div className="grid grid-cols-4 gap-1.5">
          {EYES.map((e) => (
            <Tile key={e.id} label={e.label} selected={value.eyes === e.id} onClick={() => set({ eyes: e.id })}>
              <AssistantAvatar size={64} fill decorative look={{ ...value, eyes: e.id }} />
            </Tile>
          ))}
        </div>
      </Section>

      <Section title="Cor">
        <div className="grid grid-cols-8 justify-items-center gap-y-2.5">
          {COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              title={c.label}
              aria-label={c.label}
              aria-pressed={value.color.toLowerCase() === c.value.toLowerCase()}
              onClick={() => set({ color: c.value })}
              className={cn(
                "size-7 rounded-full ring-offset-2 ring-offset-background transition",
                value.color.toLowerCase() === c.value.toLowerCase() ? "ring-2 ring-foreground" : "hover:scale-110"
              )}
              style={{ backgroundColor: c.value }}
            />
          ))}
        </div>
      </Section>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-7 items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Tile({
  label,
  selected,
  onClick,
  children,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "aglabs-avatar-host flex aspect-square items-center justify-center rounded-xl border p-1 transition",
        selected ? "border-foreground/30 bg-muted" : "border-transparent hover:bg-muted/60"
      )}
    >
      {children}
    </button>
  );
}

/** Studio with a draft and Salvar, for the side panel and the dialog. */
export function AssistantStudioPanel({ onDone }: { onDone?: () => void }) {
  const { profile, save } = useAssistant();
  const [draft, setDraft] = useState<AssistantLook | null>(null);
  const [saving, setSaving] = useState(false);
  const look = draft ?? normalizeLook(profile);

  const submit = async () => {
    setSaving(true);
    try {
      await save(normalizeLook(look));
      toast.success("Assistente atualizado");
      setDraft(null);
      onDone?.();
    } catch (err) {
      console.error("[aglabs/assistant] save failed", err);
      toast.error("Não foi possível salvar. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <AssistantStudio value={look} onChange={setDraft} />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Vale para toda a equipe.</p>
        <div className="flex gap-2">
          {draft && (
            <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Desfazer
            </Button>
          )}
          <Button size="sm" onClick={submit} disabled={saving || !draft}>
            {saving ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AssistantStudioDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Personalizar assistente</DialogTitle>
        </DialogHeader>
        {open && <AssistantStudioPanel onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
