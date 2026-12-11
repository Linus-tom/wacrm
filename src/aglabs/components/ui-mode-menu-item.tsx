"use client";

import { Moon, Sparkles, SlidersHorizontal, Sun } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useUiMode } from "@/aglabs/ui-mode";
import { useTheme } from "@/hooks/use-theme";

/** Avatar-menu item that switches between Assistente and Avançado. */
export function UiModeMenuItem() {
  const { uiMode, switchUiMode } = useUiMode();
  const toAdvanced = uiMode === "assistente";
  const Icon = toAdvanced ? SlidersHorizontal : Sparkles;
  return (
    <DropdownMenuItem
      onClick={() => switchUiMode()}
      className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
    >
      <Icon className="size-4" />
      {toAdvanced ? "Modo avançado" : "Modo assistente"}
    </DropdownMenuItem>
  );
}

/** Assistente only: light/dark lives in the avatar menu, not the top bar. */
export function ThemeMenuItem() {
  const { mode, toggleMode } = useTheme();
  const toDark = mode !== "dark";
  const Icon = toDark ? Moon : Sun;
  return (
    <DropdownMenuItem
      onClick={toggleMode}
      className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
    >
      <Icon className="size-4" />
      {toDark ? "Tema escuro" : "Tema claro"}
    </DropdownMenuItem>
  );
}
