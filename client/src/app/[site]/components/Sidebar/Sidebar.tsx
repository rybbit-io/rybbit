"use client";
import {
  AlertTriangle,
  Bot,
  ChartColumnDecreasing,
  Code,
  Database,
  File,
  Flag,
  FlaskConical,
  Funnel,
  Gauge,
  Globe2,
  LayoutDashboard,
  LayoutGrid,
  MousePointerClick,
  Rewind,
  Settings,
  Split,
  Target,
  User,
  Video,
} from "lucide-react";
import { useExtracted } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useGetSite } from "../../../../api/admin/hooks/useSites";
import { CommandPaletteTrigger } from "../../../../components/command-palette/CommandPaletteTrigger";
import { Sidebar as SidebarComponents } from "../../../../components/sidebar/Sidebar";
import { SiteSettings } from "../../../../components/SiteSettings/SiteSettings";
import { useAppEnv } from "../../../../hooks/useIsProduction";
import { DEPLOYMENT, IS_CLOUD } from "../../../../lib/const";
import { getSiteRouteContext } from "../../../../lib/siteRoute";
import { useStripeSubscription } from "../../../../lib/subscription/useStripeSubscription";
import { useEmbedPageOptions } from "../../utils";
import { SiteSelector } from "./SiteSelector";

function SidebarContent() {
  const t = useExtracted();
  const { data: subscription, isLoading: isSubscriptionLoading } = useStripeSubscription();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { embed, hideSidebar } = useEmbedPageOptions();
  const appEnv = useAppEnv();

  const { data: site } = useGetSite(Number(pathname.split("/")[1]));
  const isMobileSite = site?.type === "mobile";

  if (hideSidebar) return null;

  const { privateKey } = getSiteRouteContext(pathname);

  // Check which tab is active based on the current path
  const getTabPath = (tabName: string) => {
    const { siteId, privateKey } = getSiteRouteContext(pathname);

    // Build path: /siteId/[privateKey]/tabName
    const basePath = privateKey
      ? `/${siteId}/${privateKey}/${tabName.toLowerCase()}`
      : `/${siteId}/${tabName.toLowerCase()}`;
    const queryString = searchParams.toString();

    return queryString ? `${basePath}?${queryString}` : basePath;
  };

  const isActiveTab = (tabName: string) => {
    if (!pathname.includes("/")) return false;

    const route = getSiteRouteContext(pathname).route ?? "main";
    return route === tabName.toLowerCase();
  };

  return (
    <div className="w-56 bg-neutral-50 border-r border-neutral-150 dark:bg-neutral-900 dark:border-neutral-850 flex flex-col h-dvh">
      <div className="flex flex-col p-3 border-b border-neutral-200 dark:border-neutral-800">
        <SiteSelector />
        {/* Keyboard-first, so desktop only (this sidebar also renders in the mobile sheet). */}
        {!embed && <CommandPaletteTrigger className="mt-2 hidden md:flex" />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 pt-1">
        <div className="mt-2">
          <SidebarComponents.Item
            label={t("Main")}
            active={isActiveTab("main")}
            href={getTabPath("main")}
            icon={<LayoutDashboard className="w-4 h-4" />}
          />
        </div>
        <SidebarComponents.SectionHeader>{t("Traffic")}</SidebarComponents.SectionHeader>
        {IS_CLOUD && (
          <SidebarComponents.Item
            label={isMobileSite ? t("Screens") : t("Pages")}
            active={isActiveTab("pages")}
            href={getTabPath("pages")}
            icon={<File className="w-4 h-4" />}
          />
        )}
        <SidebarComponents.Item
          label={t("Globe")}
          active={isActiveTab("globe")}
          href={getTabPath("globe")}
          icon={<Globe2 className="w-4 h-4" />}
        />
        {IS_CLOUD && (
          <SidebarComponents.Item
            label={t("Bots")}
            active={isActiveTab("bots")}
            href={getTabPath("bots")}
            icon={<Bot className="w-4 h-4" />}
          />
        )}
        <SidebarComponents.SectionHeader>{t("Behavior")}</SidebarComponents.SectionHeader>
        <SidebarComponents.Item
          label={t("Sessions")}
          active={isActiveTab("sessions")}
          href={getTabPath("sessions")}
          icon={<Rewind className="w-4 h-4" />}
        />
        <div className="hidden md:block">
          {!isMobileSite &&
            !subscription?.planName?.startsWith("appsumo") &&
            !isSubscriptionLoading &&
            appEnv !== "demo" && (
              <SidebarComponents.Item
                label={t("Replay")}
                active={isActiveTab("replay")}
                href={getTabPath("replay")}
                icon={<Video className="w-4 h-4" />}
              />
            )}
        </div>
        <SidebarComponents.Item
          label={t("Users")}
          active={isActiveTab("users")}
          href={getTabPath("users")}
          icon={<User className="w-4 h-4" />}
        />
        <SidebarComponents.Item
          label={t("Events")}
          active={isActiveTab("events")}
          href={getTabPath("events")}
          icon={<MousePointerClick className="w-4 h-4" />}
        />
        <SidebarComponents.SectionHeader>{t("Conversion")}</SidebarComponents.SectionHeader>
        <SidebarComponents.Item
          label={t("Goals")}
          active={isActiveTab("goals")}
          href={getTabPath("goals")}
          icon={<Target className="w-4 h-4" />}
        />
        <SidebarComponents.Item
          label={t("Funnels")}
          active={isActiveTab("funnels")}
          href={getTabPath("funnels")}
          icon={<Funnel className="w-4 h-4" />}
        />
        <SidebarComponents.Item
          label={t("Journeys")}
          active={isActiveTab("journeys")}
          href={getTabPath("journeys")}
          icon={<Split className="w-4 h-4" />}
        />
        <SidebarComponents.Item
          label={t("Retention")}
          active={isActiveTab("retention")}
          href={getTabPath("retention")}
          icon={<ChartColumnDecreasing className="w-4 h-4" />}
        />
        {!privateKey && (
          <SidebarComponents.Item
            label={t("Feature Flags")}
            active={isActiveTab("feature-flags")}
            href={getTabPath("feature-flags")}
            icon={<Flag className="w-4 h-4" />}
          />
        )}
        {!privateKey && (
          <SidebarComponents.Item
            label={t("Experiments")}
            active={isActiveTab("experiments")}
            href={getTabPath("experiments")}
            icon={<FlaskConical className="w-4 h-4" />}
          />
        )}
        <SidebarComponents.SectionHeader>{t("Health")}</SidebarComponents.SectionHeader>
        <SidebarComponents.Item
          label={t("Errors")}
          active={isActiveTab("errors")}
          href={getTabPath("errors")}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        {IS_CLOUD && !isMobileSite && (
          <SidebarComponents.Item
            label={t("Performance")}
            active={isActiveTab("performance")}
            href={getTabPath("performance")}
            icon={<Gauge className="w-4 h-4" />}
          />
        )}
        {/* API Playground is desktop-only, and it and Dashboards have no private-link route, so the header
            hides with whatever is left: Query, else API Playground on desktop, else nothing */}
        {(IS_CLOUD || DEPLOYMENT || !privateKey) && (
          <div className={IS_CLOUD || DEPLOYMENT ? undefined : "hidden md:block"}>
            <SidebarComponents.SectionHeader>{t("Explore")}</SidebarComponents.SectionHeader>
          </div>
        )}
        {!privateKey && (
          <div className="hidden md:block">
            <SidebarComponents.Item
              label={t("API Playground")}
              active={isActiveTab("api-playground")}
              href={getTabPath("api-playground")}
              icon={<Code className="w-4 h-4" />}
            />
          </div>
        )}
        {(IS_CLOUD || DEPLOYMENT) && (
          <>
            <SidebarComponents.Item
              label={t("Query")}
              active={isActiveTab("query")}
              href={getTabPath("query")}
              icon={<Database className="w-4 h-4" />}
            />
            {!privateKey && (
              <SidebarComponents.Item
                label={t("Dashboards")}
                active={isActiveTab("dashboards")}
                href={getTabPath("dashboards")}
                icon={<LayoutGrid className="w-4 h-4" />}
              />
            )}
          </>
        )}
        {/* <SidebarComponents.Item
          label="Reports"
          active={isActiveTab("reports")}
          href={getTabPath("reports")}
          icon={<ChartBarDecreasing className="w-4 h-4" />}
          /> */}
        {!embed && (
          <>
            <SidebarComponents.SectionHeader>{t("Settings")}</SidebarComponents.SectionHeader>
            <SiteSettings
              siteId={site?.siteId ?? 0}
              trigger={
                <button
                  type="button"
                  className="px-3 py-2 rounded-lg transition-colors w-full text-left text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:text-white dark:hover:bg-neutral-800/50 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950 dark:focus-visible:ring-neutral-300"
                >
                  <span className="flex items-center gap-2">
                    <Settings className="h-4 w-4" />
                    <span className="text-sm">{t("Site Settings")}</span>
                  </span>
                </button>
              }
            />
          </>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <Suspense fallback={null}>
      <SidebarContent />
    </Suspense>
  );
}
