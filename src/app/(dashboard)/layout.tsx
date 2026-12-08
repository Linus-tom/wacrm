import type { Metadata } from "next";
import { getPedidosPilotoAccess } from "@/aglabs/pedidos-piloto/access";
import { DashboardShell } from "./dashboard-shell";

// Server layout: no-index metadata and server-resolved module access
// for the authed app. robots.ts already disallows these paths at the
// crawler-level and middleware redirects unauthenticated visitors, so
// this is belt-and-suspenders — but SEO-critical if a URL ever leaks
// via a link shared externally.
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const showPedidosPiloto = await getPedidosPilotoAccess() === "allowed";
  return <DashboardShell showPedidosPiloto={showPedidosPiloto}>{children}</DashboardShell>;
}
