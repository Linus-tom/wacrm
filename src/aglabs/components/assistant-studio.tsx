"use client";

// AG LABS: the assistant studio (#35). Name, finish (Pelúcia/Plano),
// shape, eyes and color, in the spirit of the OpenBot and Rakazo avatar
// pickers: a narrow column of four-tile rows, with Salvar pinned to the
// foot so it stays in view. Used in the assistant page's side panel and in
// a dialog.
import { useEffect, useState, type ReactNode } from "react";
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
import { PLUSH_FILES } from "@/aglabs/assistant/avatar-data";
import { loadPlush } from "@/aglabs/assistant/plush";
import { AssistantAvatar } from "./assistant-avatar";

interface StudioProps {
  value: AssistantLook;
  onChange: (look: AssistantLook) => void;
}

export function AssistantStudio({ value, onChange }: StudioProps) {
  const set = (patch: Partial<AssistantLook>) => onChange({ ...value, ...patch });

  // Every shape tile shows at once instead of one by one.
  useEffect(() => {
    for (const s of SHAPES) loadPlush(PLUSH_FILES[s.id]).catch(() => undefined);
  }, []);

  return (
    <div className="flex flex-col gap-4 text-left">
      <div className="flex items-center gap-2.5">
        <AssistantAvatar size={40} look={value} />
        <Input
          id="aglabs-assistant-name"
          aria-label="Nome do assistente"
          value={value.name}
          maxLength={NAME_MAX}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={DEFAULT_LOOK.name}
        />
      </div>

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
        <div className="grid grid-cols-4 gap-1.5">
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
              <AssistantAvatar size={56} fill decorative look={{ ...value, eyes: e.id }} />
            </Tile>
          ))}
        </div>
      </Section>

      <Section title="Cor">
        <div className="grid grid-cols-8 justify-items-center gap-y-2">
          {COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              title={c.label}
              aria-label={c.label}
              aria-pressed={value.color.toLowerCase() === c.value.toLowerCase()}
              onClick={() => set({ color: c.value })}
              className={cn(
                "size-6 rounded-full ring-offset-2 ring-offset-background transition",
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
    <section className="flex flex-col gap-1.5">
      <div className="flex h-7 items-center justify-between">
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
        "aglabs-avatar-host flex aspect-square items-center justify-center rounded-xl border p-0.5 transition",
        selected ? "border-foreground/30 bg-muted" : "border-transparent hover:bg-muted/60"
      )}
    >
      {children}
    </button>
  );
}

/** Studio with a draft and Salvar pinned at the foot, for the side panel
 *  and the dialog. Fills its parent: only the tiles scroll when the screen
 *  is short. */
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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <AssistantStudio value={look} onChange={setDraft} />
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3">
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
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-[320px]">
        <DialogHeader className="border-b border-border px-4 py-3">
          <DialogTitle className="text-sm">Personalizar</DialogTitle>
        </DialogHeader>
        {open && <AssistantStudioPanel onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
