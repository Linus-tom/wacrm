"use client";

import { Mic, Send } from "lucide-react";
import { GatedButton } from "@/components/ui/gated-button";

export function AssistantComposerAction({
  hasText,
  canSend,
  sendDisabled,
  micDisabled,
  gateReason,
  sendLabel,
  micLabel,
  onSend,
  onRecord,
}: {
  hasText: boolean;
  canSend: boolean;
  sendDisabled: boolean;
  micDisabled: boolean;
  gateReason: string;
  sendLabel: string;
  micLabel: string;
  onSend: () => void;
  onRecord: () => void;
}) {
  const label = hasText ? sendLabel : micLabel;
  const Icon = hasText ? Send : Mic;
  return (
    // Put flex order on the slot, not on the button nested in GatedButton.
    <div className="order-1 flex shrink-0 sm:order-3">
      <GatedButton
        type="button"
        size="icon-lg"
        canAct={canSend}
        gateReason={gateReason}
        disabled={hasText ? sendDisabled : micDisabled}
        onClick={hasText ? onSend : onRecord}
        title={label}
        aria-label={label}
        className="hover:bg-primary/90 disabled:opacity-40"
      >
        <Icon className="size-4" />
      </GatedButton>
    </div>
  );
}
