"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { AccountAccessAlert } from "@/components/layout/account-access-alert";
import { PresenceHeartbeat } from "@/components/presence/presence-heartbeat";
import { BrowserNotificationsListener } from "@/components/notifications/browser-notifications-listener";
// AG LABS: Assistente / Avançado mode (src/aglabs).
import { HOME_OF, UiModeProvider, useUiMode } from "@/aglabs/ui-mode";
import { AssistenteSidebar } from "@/aglabs/components/assistente-sidebar";
import { AssistantProvider } from "@/aglabs/assistant/context";
import { AssistantChatProvider } from "@/aglabs/assistant/chat";
import {
  BootstrapLoading,
  OnboardingProvider,
  ONBOARDING_PATH,
  useOnboardingStatus,
} from "@/aglabs/components/onboarding-gate";
import { resolveLanding } from "@/aglabs/onboarding/landing";
import { EvolutionConnectionHealthAlert } from "@/components/settings/evolution/connection-health-alert"; // AG LABS

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

function DashboardSetup({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { uiMode, ready } = useUiMode();
  const atHome = pathname === HOME_OF.assistente;
  // The upstream post-login landing goes to Início, unless this is an
  // explicit Visão geral visit. Pick the final route without mounting an
  // intermediate dashboard (or Início when the wizard should auto-start).
  const fromDashboard =
    ready &&
    uiMode === "assistente" &&
    pathname === "/dashboard" &&
    !params.has("visao");
  const assistenteEntry =
    ready && uiMode === "assistente" && (atHome || fromDashboard);
  const home = ready && (atHome || fromDashboard);
  return (
    <OnboardingProvider
      active={home || (ready && pathname === ONBOARDING_PATH)}
      home={home}
    >
      <DashboardShellInner
        assistenteEntry={assistenteEntry}
        fromDashboard={fromDashboard}
      >
        {children}
      </DashboardShellInner>
    </OnboardingProvider>
  );
}

function DashboardShellInner({
  children,
  assistenteEntry,
  fromDashboard,
}: {
  children: React.ReactNode;
  assistenteEntry: boolean;
  fromDashboard: boolean;
}) {
  const { user, profile, loading, profileLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { uiMode, ready } = useUiMode();
  const onboarding = useOnboardingStatus();

  // Sidebar drawer state — only used on mobile. On lg+ the sidebar is
  // always visible and this stays at `false` (ignored by the component).
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const landing = resolveLanding({
    session: loading ? "checking" : user ? "signed-in" : "signed-out",
    ready: ready && (!profileLoading || !!profile),
    assistenteEntry,
    assistenteHomeRedirect: fromDashboard ? HOME_OF.assistente : null,
    entryReady: onboarding.entryReady,
    startWizard:
      onboarding.pending &&
      onboarding.progress.autoStart &&
      !onboarding.snoozed,
  });
  const target = landing.kind === "replace" ? landing.href : null;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (landing.kind !== "render" || !user) return <BootstrapLoading />;

  // AG LABS: the onboarding is full screen, without sidebar or header.
  if (pathname === ONBOARDING_PATH) {
    return <main className="min-h-screen overflow-y-auto bg-background">{children}</main>;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Reports this tab's online/away presence once we know a user is
          signed in. Headless — renders nothing. */}
      <PresenceHeartbeat />
      {/* Desktop alerts for new customer messages (opt-in via Settings →
          Your profile). Headless — renders nothing. */}
      <BrowserNotificationsListener />
      {/* AG LABS: Modo Assistente has its own sidebar; Avançado keeps upstream's. */}
      {uiMode === "assistente" ? (
        <AssistenteSidebar open={sidebarOpen} onClose={closeSidebar} />
      ) : (
        <Sidebar open={sidebarOpen} onClose={closeSidebar} />
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden" inert={sidebarOpen}>
        <Header onOpenSidebar={() => setSidebarOpen(true)} sidebarOpen={sidebarOpen} />
        {/* Thinner horizontal padding on mobile so cards have room to breathe. */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* Above every page: writes are being rejected and here's why.
              Renders nothing unless the account/role failed to resolve. */}
          <AccountAccessAlert />
          <EvolutionConnectionHealthAlert />
          {children}
        </main>
      </div>
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <Suspense fallback={<BootstrapLoading />}>
        <AssistantProvider>
          <AssistantChatProvider>
            <UiModeProvider>
              <DashboardSetup>{children}</DashboardSetup>
            </UiModeProvider>
          </AssistantChatProvider>
        </AssistantProvider>
      </Suspense>
    </AuthProvider>
  );
}
