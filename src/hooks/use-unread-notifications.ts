"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  notificationsAccountFilter,
  unreadCountChange,
} from "@/lib/notifications/unread-count";
import type { Notification } from "@/types";

/** AG LABS: how often a visible tab recounts even without Realtime events. */
const UNREAD_RESYNC_MS = 60_000;

/**
 * Count of unread notifications for the current user. Used by the
 * sidebar to surface a badge on the Notifications nav entry.
 */
export function useUnreadNotifications(): number {
  const { accountId } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!accountId) return;
    const supabase = createClient();
    let cancelled = false;

    const loadCount = async () => {
      // head:true skips fetching rows — we only need the `count`
      // supabase-js returns alongside the (empty) response body.
      const { count: unreadCount, error } = await supabase
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("account_id", accountId)
        .is("read_at", null);
      if (cancelled || error) return;
      setCount(unreadCount ?? 0);
    };

    void loadCount();

    const channel = supabase
      .channel(`notifications-unread-count:${accountId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: notificationsAccountFilter(accountId),
        },
        (payload) => {
          const change = unreadCountChange(
            {
              eventType: payload.eventType,
              new: payload.new as Partial<Notification>,
              old: payload.old as Partial<Notification>,
            },
            accountId,
          );
          if (change.kind === "refetch") {
            void loadCount();
          } else if (change.delta !== 0) {
            setCount((n) => Math.max(0, n + change.delta));
          }
        },
      )
      // AG LABS: Realtime does not replay what happened while the socket
      // was down (laptop asleep, tab in the background, network blip), so
      // recount whenever the channel (re)subscribes.
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void loadCount();
      });

    // AG LABS: and whenever the tab comes back, plus a slow safety net while
    // it is visible, so a handoff never waits for a page reload to show up.
    const resync = () => {
      if (document.visibilityState === "visible") void loadCount();
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", resync);
    window.addEventListener("online", resync);
    const timer = window.setInterval(resync, UNREAD_RESYNC_MS);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", resync);
      window.removeEventListener("online", resync);
      window.clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [accountId]);

  return accountId ? count : 0;
}
