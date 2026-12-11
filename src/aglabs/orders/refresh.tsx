"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function OrdersRefresh({ label, auto = false }: { label: string; auto?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!auto || pending) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, 30_000 + Math.random() * 5_000);
    return () => window.clearInterval(timer);
  }, [auto, pending, router]);

  return <Button variant="outline" size="lg" type="button" disabled={pending} aria-busy={pending}
    onClick={() => startTransition(() => router.refresh())}>
    <RefreshCw className={cn("size-4", pending && "motion-safe:animate-spin")} aria-hidden />
    {label}
  </Button>;
}
