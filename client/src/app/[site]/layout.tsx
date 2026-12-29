"use client";
import { useWindowSize } from "@uidotdev/usehooks";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useExtracted } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppSidebar } from "../../components/AppSidebar";
import { Button } from "../../components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../components/ui/tooltip";
import { getMainDashboardPath, getSiteRouteContext } from "../../lib/siteRoute";
import { useStore } from "../../lib/store";
import { useSyncStateWithUrl } from "../../lib/urlParams";
import { Footer } from "../components/Footer";
import { Header } from "./components/Header/Header";
import { Sidebar } from "./components/Sidebar/Sidebar";
import { useEmbedPageOptions } from "./utils";

function isMainDashboardPath(pathname: string) {
  return getSiteRouteContext(pathname).route === "main";
}

function SidebarToggle({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const t = useExtracted();
  const name = t("Rybbit Sidebar");
  const label = expanded ? t("Collapse {name}", { name }) : t("Expand {name}", { name });
  const Icon = expanded ? PanelLeftClose : PanelLeftOpen;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="smIcon"
          className="text-neutral-600 hover:bg-neutral-150 dark:text-neutral-400"
          aria-label={label}
          aria-expanded={expanded}
          aria-controls="site-sidebar"
          onClick={onToggle}
        >
          <Icon className="size-5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { setSiteContext, site, privateKey } = useStore();
  const { embed, hideSidebar } = useEmbedPageOptions();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Sync store state with URL parameters
  useSyncStateWithUrl();

  useEffect(() => {
    const routeContext = getSiteRouteContext(pathname);
    if (!routeContext.siteId || isNaN(Number(routeContext.siteId))) return;
    if (routeContext.siteId === site && routeContext.privateKey === privateKey) return;

    setSiteContext(routeContext.siteId, routeContext.privateKey);
  }, [pathname, privateKey, setSiteContext, site]);

  useEffect(() => {
    if (!hideSidebar || isMainDashboardPath(pathname)) return;

    const mainPath = getMainDashboardPath(pathname);
    if (!mainPath) return;

    router.replace(`${mainPath}${window.location.search}`);
  }, [hideSidebar, pathname, router]);

  const { width } = useWindowSize();

  if (width && width < 768) {
    return (
      <div>
        <Header />
        <div>{children}</div>
      </div>
    );
  }

  return (
    <div className="flex flex-row h-dvh">
      <AppSidebar>
        <SidebarToggle expanded={sidebarOpen} onToggle={() => setSidebarOpen(open => !open)} />
      </AppSidebar>
      <div className="flex flex-1 overflow-hidden">
        {!hideSidebar && (
          <div id="site-sidebar" className="max-md:hidden" hidden={!embed && !sidebarOpen}>
            <Sidebar />
          </div>
        )}
        <div className="flex-1 overflow-auto">
          <div className="min-h-full flex flex-col">
            {/* <div className="px-4 py-2 max-w-[1400px] mx-auto w-full mb-4"> */}
            <Header />
            <div className="flex-1">{children}</div>
            {!pathname.includes("/map") &&
              !pathname.includes("/realtime") &&
              !pathname.includes("/replay") &&
              !pathname.includes("/globe") &&
              !pathname.includes("/api-playground") &&
              !pathname.includes("/query") && <Footer disabled={embed} />}
          </div>
        </div>
      </div>
    </div>
  );
}
