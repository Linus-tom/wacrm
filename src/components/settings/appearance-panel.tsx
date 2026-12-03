"use client";

import { Check, Moon, Sun } from "lucide-react";

import { useTheme } from "@/hooks/use-theme";
import { MODES, THEMES } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { SettingsPanelHead } from "./settings-panel-head";

/**
 * Appearance panel — light/dark mode + accent color.
 *
 * Both apply and persist immediately (localStorage, device-scoped; the
 * boot script in layout.tsx replays them before first paint). AG LABS:
 * compact — a two-option mode switch and a row of swatches, each named
 * underneath, with the active one marked on the swatch itself.
 */
export function AppearancePanel() {
  const { theme, setTheme, mode, setMode } = useTheme();
  const t = useTranslations("Settings.appearance");

  return (
    <section className="max-w-3xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t("title")} description={t("description")} />

      <div className="space-y-6">
        <div className="space-y-2">
          <h3 id="appearance-mode" className="text-sm font-medium text-foreground">
            {t("mode")}
          </h3>
          <div
            role="radiogroup"
            aria-labelledby="appearance-mode"
            className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5"
          >
            {MODES.map((m) => {
              const active = m === mode;
              const Icon = m === "light" ? Sun : Moon;
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMode(m)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm capitalize transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-card font-medium text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {t(`modes.${m}`)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <h3 id="appearance-accent" className="text-sm font-medium text-foreground">
            {t("accentColor")}
          </h3>
          <div
            role="radiogroup"
            aria-labelledby="appearance-accent"
            className="flex flex-wrap gap-x-3 gap-y-3"
          >
            {THEMES.map((th) => {
              const active = th.id === theme;
              return (
                <button
                  key={th.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTheme(th.id)}
                  className="group flex w-[4.5rem] flex-col items-center gap-1.5 rounded-md focus-visible:outline-none"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-shadow",
                      "group-focus-visible:ring-2 group-focus-visible:ring-ring",
                      active
                        ? "ring-2 ring-foreground/70"
                        : "group-hover:ring-2 group-hover:ring-border",
                    )}
                    style={{
                      background: th.swatch,
                      boxShadow: "inset 0 0 0 1px oklch(0 0 0 / 0.08)",
                    }}
                  >
                    {active && (
                      <Check className="size-4 text-white drop-shadow" strokeWidth={3} />
                    )}
                  </span>
                  <span
                    className={cn(
                      "text-center text-xs leading-tight",
                      active ? "font-medium text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {t(`themes.${th.id}.name`)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
