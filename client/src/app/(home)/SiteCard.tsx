import { Tag, Settings, Smartphone } from "lucide-react";
import { useExtracted } from "next-intl";
import Link from "next/link";
import { ReactNode, Ref, useRef } from "react";
import { SiteCardMetrics } from "@/api/analytics/endpoints/siteCards";
import { useGetOverview } from "@/api/analytics/hooks/useGetOverview";
import { useGetOverviewBucketed } from "@/api/analytics/hooks/useGetOverviewBucketed";
import { ChangePercentage } from "@/app/[site]/main/components/MainSection/Overview";
import { Favicon } from "@/components/Favicon";
import { SiteSessionChart } from "@/components/SiteSessionChart";
import { SiteSettings } from "@/components/SiteSettings/SiteSettings";
import { TagEditor } from "@/components/TagEditor";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useInView } from "@/hooks/useInView";
import { LITE_DASHBOARD } from "@/lib/const";
import { useStore } from "@/lib/store";
import { cn, formatter } from "@/lib/utils";

export interface SiteCardProps {
  siteId: number;
  name: string;
  domain: string;
  tags?: string[];
  /** The viewer may edit this site's tags (sites:configure on it). */
  canEditTags?: boolean;
  allTags?: string[];
  onTagsUpdated?: () => void;
  selectedTags?: string[];
  onTagClick?: (tag: string) => void;
  siteType?: "web" | "mobile" | null;
  /**
   * Set while picking sites to edit together: the card toggles its checkbox instead of
   * opening the site. `disabled` when the viewer can't configure this site.
   */
  selection?: SiteCardSelection;
}

type SiteCardSelection = { selected: boolean; disabled: boolean; onToggle: () => void };

export function SiteCard(props: SiteCardProps) {
  const { siteId } = props;
  const { ref, isInView } = useInView({
    // Start loading slightly before the card comes into view
    rootMargin: "200px",
    // Once data is loaded, keep it loaded even when scrolling away
    persistVisibility: true,
  });

  // Track if we've ever loaded data successfully
  const hasLoadedData = useRef(false);

  const { bucket } = useStore();

  const { data, isLoading, isSuccess } = useGetOverviewBucketed({
    site: siteId,
    bucket,
    useFilters: false,
    lite: LITE_DASHBOARD,
    props: {
      enabled: isInView,
    },
  });

  const {
    data: overviewData,
    isLoading: isOverviewLoading,
    isSuccess: isOverviewSuccess,
  } = useGetOverview({
    site: siteId,
    useFilters: false,
    lite: LITE_DASHBOARD,
  });

  // Previous period - automatically handles both regular time-based and past-minutes queries
  const { data: overviewDataPrevious } = useGetOverview({
    site: siteId,
    periodTime: "previous",
    useFilters: false,
    lite: LITE_DASHBOARD,
  });

  // Update the hasLoadedData ref when data loads successfully
  if (isSuccess && isOverviewSuccess && !hasLoadedData.current) {
    hasLoadedData.current = true;
  }

  // Show skeleton when loading or not yet in view, but not if we've already loaded data previously
  const showSkeleton = (isLoading || isOverviewLoading || !isInView) && !hasLoadedData.current;

  return (
    <SiteCardView
      {...props}
      cardRef={ref}
      data={data}
      overviewData={overviewData}
      overviewDataPrevious={overviewDataPrevious}
      showSkeleton={showSkeleton}
    />
  );
}

export function BatchedSiteCard({ metrics, ...props }: SiteCardProps & { metrics?: SiteCardMetrics }) {
  const { ref, isInView } = useInView({ rootMargin: "200px", persistVisibility: true });
  return (
    <SiteCardView
      {...props}
      cardRef={ref}
      data={metrics?.series}
      overviewData={metrics?.current}
      overviewDataPrevious={metrics?.previous}
      showSkeleton={!metrics}
      showChart={isInView}
    />
  );
}

function SiteCardView({
  siteId,
  name,
  domain,
  tags = [],
  canEditTags = false,
  allTags = [],
  onTagsUpdated,
  onTagClick,
  siteType,
  selection,
  cardRef,
  data,
  overviewData,
  overviewDataPrevious,
  showSkeleton,
  showChart = true,
}: SiteCardProps & {
  cardRef: Ref<HTMLDivElement>;
  data?: SiteCardMetrics["series"];
  overviewData?: SiteCardMetrics["current"];
  overviewDataPrevious?: SiteCardMetrics["previous"];
  showSkeleton: boolean;
  showChart?: boolean;
}) {
  const t = useExtracted();
  const hasData = (overviewData?.sessions || 0) > 0;
  const checkbox = selection ? (
    <Checkbox
      checked={selection.selected}
      disabled={selection.disabled}
      onCheckedChange={selection.onToggle}
      // The card around it toggles on click too.
      onClick={e => e.stopPropagation()}
      aria-label={t("Select {name}", { name })}
    />
  ) : null;
  return (
    <SiteCardShell siteId={siteId} selection={selection}>
      <div
        ref={cardRef}
        className={cn(
          "flex flex-col md:flex-row md:justify-between gap-3 rounded-lg bg-white dark:bg-neutral-900/70 px-3 py-2 border border-neutral-100 dark:border-neutral-850 transition-all duration-300 motion-safe:hover:translate-y-[-2px] w-full",
          selection?.selected && "border-neutral-300 dark:border-neutral-600"
        )}
      >
        {showSkeleton ? (
          <>
            <div className="flex gap-2 items-center">
              {checkbox}
              <Favicon domain={domain} className="w-6 h-6" siteType={siteType} siteId={siteId} />
              <span className="text-lg font-medium truncate group-hover:underline transition-all">{name}</span>
            </div>
            <div className="flex gap-2 items-center">
              <Skeleton className="h-[64px] w-[200px] rounded-md" />
              <div className="grid grid-cols-2 gap-2 w-[250px]">
                <div className="flex flex-col gap-1 p-2">
                  <Skeleton className="h-3 w-12" />
                  <Skeleton className="h-6 w-16" />
                </div>
                <div className="flex flex-col gap-1 p-2">
                  <Skeleton className="h-3 w-10" />
                  <Skeleton className="h-6 w-14" />
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-2 items-center">
              {checkbox}
              <Favicon domain={domain} className="w-6 h-6" siteType={siteType} siteId={siteId} />
              <span className="text-lg font-medium truncate group-hover:underline transition-all">{name}</span>
              {siteType && siteType !== "web" && (
                <Badge variant="outline" className="text-xs gap-1 shrink-0">
                  <Smartphone className="h-3 w-3" />
                  {t("App")}
                </Badge>
              )}
              <div onClick={e => e.preventDefault()} className={selection ? "hidden" : undefined}>
                <Tooltip>
                  <SiteSettings
                    siteId={siteId}
                    lazy
                    trigger={
                      <TooltipTrigger asChild>
                        <button className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors">
                          <Settings className="h-4 w-4 text-neutral-400" />
                        </button>
                      </TooltipTrigger>
                    }
                  />
                  <TooltipContent>{t("Site Settings")}</TooltipContent>
                </Tooltip>
              </div>
              {/* Tags display */}
              <div onClick={e => e.preventDefault()} className="flex items-center gap-1">
                {tags.slice(0, 3).map(tag => {
                  return (
                    <Badge
                      key={tag}
                      variant={"default"}
                      className={`text-xs ${onTagClick ? "cursor-pointer" : ""}`}
                      onClick={onTagClick ? () => onTagClick(tag) : undefined}
                    >
                      {tag}
                    </Badge>
                  );
                })}
                {tags.length > 3 && (
                  <Badge variant="outline" className="text-xs">
                    +{tags.length - 3}
                  </Badge>
                )}
                {canEditTags && onTagsUpdated && !selection && (
                  <Tooltip>
                    <TagEditor
                      siteId={siteId}
                      currentTags={tags}
                      allTags={allTags}
                      onTagsUpdated={onTagsUpdated}
                      trigger={
                        <TooltipTrigger asChild>
                          <button className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors">
                            <Tag className="h-4 w-4 text-neutral-400" />
                          </button>
                        </TooltipTrigger>
                      }
                    />
                    <TooltipContent>{t("Edit Tags")}</TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-4 items-start sm:items-center justify-between">
              <div className="relative rounded-md w-40 h-12.5">
                {showChart && <SiteSessionChart data={data ?? []} />}
                {!hasData && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/70 dark:bg-neutral-900/70 backdrop-blur-sm">
                    <span className="text-sm text-neutral-500 dark:text-neutral-400">{t("No data available")}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 w-full sm:w-75">
                <div className="flex flex-col items-start gap-1 rounded-md p-2 transition-colors">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">{t("Sessions")}</div>
                  <div className="font-semibold text-xl flex gap-2">
                    {formatter(overviewData?.sessions ?? 0)}{" "}
                    {overviewData?.sessions && overviewDataPrevious?.sessions ? (
                      <ChangePercentage current={overviewData?.sessions} previous={overviewDataPrevious?.sessions} />
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col items-start gap-1 rounded-md p-2 transition-colors">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">{t("Users")}</div>
                  <div className="font-semibold text-xl flex gap-2">
                    {formatter(overviewData?.users ?? 0)}{" "}
                    {overviewData?.users && overviewDataPrevious?.users ? (
                      <ChangePercentage current={overviewData?.users} previous={overviewDataPrevious?.users} />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </SiteCardShell>
  );
}

/** A link to the site, or, while picking sites, a click target that toggles the card's checkbox. */
function SiteCardShell({
  siteId,
  selection,
  children,
}: {
  siteId: number;
  selection?: SiteCardSelection;
  children: ReactNode;
}) {
  const t = useExtracted();
  if (!selection) {
    return <Link href={`/${siteId}`}>{children}</Link>;
  }
  return (
    <div
      onClick={selection.disabled ? undefined : selection.onToggle}
      title={selection.disabled ? t("Your role can't change this site's settings") : undefined}
      className={selection.disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}
    >
      {children}
    </div>
  );
}
