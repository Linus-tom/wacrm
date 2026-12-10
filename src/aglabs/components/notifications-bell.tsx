"use client";

// AG LABS: in Modo Assistente the sidebar has no Notificações entry, so the
// bell sits in the header between Tom and the theme toggle, with the count
// of unread notifications (handoffs to the team, assignments…).
import Link from "next/link";
import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";

export function NotificationsBell() {
  const t = useTranslations("Sidebar");
  const unread = useUnreadNotifications();
  const label = unread > 0 ? `${t("notifications")} (${unread})` : t("notifications");
  return (
    <Link
      href="/notifications"
      aria-label={label}
      title={label}
      className="relative flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Bell className="h-5 w-5" />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
