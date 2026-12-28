"use client";

import { useWindowSize } from "@uidotdev/usehooks";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { useExtracted } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { useUserOrganizations } from "../../api/admin/hooks/useOrganizations";
import { useGetSitesFromOrg } from "../../api/admin/hooks/useSites";
import { useTeams } from "../../api/admin/hooks/useTeams";
import { AppSidebar } from "../../components/AppSidebar";
import { CreateOrganizationDialog } from "../../components/CreateOrganizationDialog";
import { DateSelector } from "../../components/DateSelector/DateSelector";
import { NoOrganization } from "../../components/NoOrganization";
import { OrganizationSelector } from "../../components/OrganizationSelector";
import { NavigationSidebar } from "../../components/sidebar/NavigationSidebar";
import { StandardPage } from "../../components/StandardPage";
import { TeamSelector } from "../../components/TeamSelector";
import { Button } from "../../components/ui/button";
import { Card, CardDescription, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { MultiSelect } from "../../components/ui/multi-select";
import { Pagination } from "../../components/pagination";
import { useOrgPermissions } from "../../hooks/usePermissions";
import { useSetPageTitle } from "../../hooks/useSetPageTitle";
import { authClient } from "../../lib/auth";
import { IS_CLOUD } from "../../lib/const";
import { canGoBack, canGoForward, goBack, goForward, useStore } from "../../lib/store";
import { useStripeSubscription } from "../../lib/subscription/useStripeSubscription";
import { useSyncStateWithUrl } from "../../lib/urlParams";
import { AddSite } from "../components/AddSite";
import { PlanRequiredNotice, useCheckoutReturn } from "../components/PlanRequired";
import { BulkEditSheet } from "./bulkEdit/BulkEditSheet";
import { BulkSelectionBar } from "./bulkEdit/BulkSelectionBar";
import { SiteCards } from "./SiteCards";
import { StartTrial } from "./StartTrial";

// Bound both rendering and the lite analytics batch for large organizations.
const PAGE_SIZE = 20;

export default function Home() {
  const t = useExtracted();
  useSetPageTitle("Home");
  useSyncStateWithUrl();

  const { width } = useWindowSize();
  const isDesktop = width !== null && width >= 768;

  const { time, setTime } = useStore();
  const { data: activeOrganization, isPending } = authClient.useActiveOrganization();

  // Back from checkout started from the banner below: keep asking until the sites are on.
  const checkoutReturnPending = useCheckoutReturn();
  const {
    data: sites,
    refetch: refetchSites,
    isLoading: isLoadingSites,
  } = useGetSitesFromOrg(activeOrganization?.id, {
    refetchInterval: checkoutReturnPending
      ? query => (query.state.data?.sites.some(site => site.requiresPlan) ? 3000 : false)
      : undefined,
  });

  const {
    data: userOrganizationsData,
    isLoading: isLoadingOrganizations,
    refetch: refetchOrganizations,
  } = useUserOrganizations();

  // On cloud an organization without a trial or plan can't track anything, so an empty
  // home page asks for a website and a plan instead of offering "Add Website".
  const { data: subscription, isLoading: isLoadingSubscription } = useStripeSubscription();
  const hasNoPlan =
    IS_CLOUD && !!subscription && subscription.status !== "active" && subscription.status !== "trialing";

  // Consolidated loading state
  const isLoading = isLoadingOrganizations || isPending || isLoadingSites || (IS_CLOUD && isLoadingSubscription);

  // Check if user has organizations
  const hasOrganizations = Array.isArray(userOrganizationsData) && userOrganizationsData.length > 0;
  const hasNoOrganizations = !isLoading && !hasOrganizations;

  // What the user may do in the active organization
  const { can } = useOrgPermissions(activeOrganization?.id);
  const canAddSites = hasOrganizations && can("sites:create");
  const cantAddSitesReason = t("You don't have permission to add sites to this organization");

  // Check if we should show sites content
  const shouldShowSites = hasOrganizations && !isLoading;
  const hasNoSites = shouldShowSites && (!sites?.sites || sites.sites.length === 0);
  const sitesRequirePlan = shouldShowSites && !checkoutReturnPending && !!sites?.sites?.some(site => site.requiresPlan);

  const { data: teamsData } = useTeams(activeOrganization?.id);

  const [createOrgDialogOpen, setCreateOrgDialogOpen] = useState(false);
  const [nameFilter, setNameFilter] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>("all");
  const [page, setPage] = useState(1);

  // Picking several sites to edit their settings together. The selection survives
  // paging and filtering, so "filter by tag, select all" can be repeated to build it up.
  const [selecting, setSelecting] = useState(false);
  const [selectedSiteIds, setSelectedSiteIds] = useState<ReadonlySet<number>>(new Set());
  // Bumped on every open so the sheet starts from a clean slate.
  const [bulkEdit, setBulkEdit] = useState({ open: false, session: 0 });
  const stopSelecting = () => {
    setSelecting(false);
    setSelectedSiteIds(new Set());
  };

  // Teams and tags belong to one organization: switching keeps this page mounted,
  // and a stale filter would hide every site of the new one.
  const [filtersOrganizationId, setFiltersOrganizationId] = useState(activeOrganization?.id);
  if (activeOrganization?.id && activeOrganization.id !== filtersOrganizationId) {
    setFiltersOrganizationId(activeOrganization.id);
    setSelectedTags([]);
    setSelectedTeamFilter("all");
    stopSelecting();
    // A new session unmounts the sheet, so nothing it held about the old organization survives.
    setBulkEdit(prev => ({ open: false, session: prev.session + 1 }));
  }

  // Filters run over the full org list, so changing them should jump back to
  // the first page of results.
  useEffect(() => {
    setPage(1);
  }, [nameFilter, selectedTags, selectedTeamFilter]);

  // Compute unique tags from all sites
  const allTags = useMemo(() => {
    const tags = sites?.sites?.flatMap(s => s.tags || []) || [];
    return Array.from(new Set(tags)).toSorted();
  }, [sites?.sites]);

  // Track hydration to avoid mismatch with date-dependent disabled states
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => setIsMounted(true), []);

  const teams = teamsData?.teams || [];

  // Filter sites by name, tags, and team
  const filteredSites = sites?.sites?.filter(site => {
    const matchesDomain = site.name.toLowerCase().includes(nameFilter.toLowerCase());
    const matchesTags = selectedTags.length === 0 || selectedTags.some(tag => site.tags?.includes(tag));
    let matchesTeam = true;
    if (selectedTeamFilter === "unassigned") {
      matchesTeam = !site.teams || site.teams.length === 0;
    } else if (selectedTeamFilter !== "all") {
      matchesTeam = site.teams?.some(t => t.id === selectedTeamFilter) || false;
    }
    return matchesDomain && matchesTags && matchesTeam;
  });

  // Paginate the filtered list so only PAGE_SIZE cards mount at once. safePage
  // clamps the current page when filtering shrinks the result set below it.
  const totalFiltered = filteredSites?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedSites = filteredSites?.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const hasNoMatches = totalFiltered === 0;

  // Handle successful organization creation
  const handleOrganizationCreated = () => {
    refetchOrganizations();
    refetchSites();
  };

  // Bulk editing only reaches sites the viewer may configure.
  const canConfigureSite = (site: { permissions?: string[] }) => site.permissions?.includes("sites:configure") ?? false;
  const configurableSiteCount = sites?.sites?.filter(canConfigureSite).length ?? 0;
  const matchingConfigurableSites = filteredSites?.filter(canConfigureSite) ?? [];
  const selectedSites = sites?.sites?.filter(site => selectedSiteIds.has(site.siteId) && canConfigureSite(site)) ?? [];
  const allMatchingSelected =
    matchingConfigurableSites.length > 0 && matchingConfigurableSites.every(site => selectedSiteIds.has(site.siteId));

  const toggleSiteSelected = (siteId: number) => {
    setSelectedSiteIds(prev => {
      const next = new Set(prev);
      if (!next.delete(siteId)) next.add(siteId);
      return next;
    });
  };
  const toggleAllMatching = () => {
    setSelectedSiteIds(prev => {
      const next = new Set(prev);
      matchingConfigurableSites.forEach(site =>
        allMatchingSelected ? next.delete(site.siteId) : next.add(site.siteId)
      );
      return next;
    });
  };

  // Handle tag click to toggle filter
  const handleTagClick = (tag: string) => {
    setSelectedTags(prev => (prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]));
  };

  const hasSites = shouldShowSites && sites?.sites && sites.sites.length > 0;

  // 36px in the mobile filter row beside the full-size search input, 32px beside the date controls on desktop.
  const renderTeamSelector = (size: "default" | "sm") => (
    <TeamSelector
      teams={teams}
      value={selectedTeamFilter}
      onValueChange={setSelectedTeamFilter}
      canCreateTeam={hasOrganizations && can("teams:manage")}
      size={size}
    />
  );

  const dateControls = (
    <div className="flex items-center gap-2">
      <DateSelector time={time} setTime={setTime} />
      <div className="flex items-center">
        <Button
          variant="secondary"
          size="icon"
          onClick={goBack}
          disabled={!canGoBack(time)}
          className="rounded-r-none h-8 w-8"
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          onClick={goForward}
          disabled={!isMounted || !canGoForward(time)}
          className="rounded-l-none -ml-px h-8 w-8"
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );

  const addSite = <AddSite disabled={!canAddSites} disabledReason={cantAddSitesReason} />;

  // On phones the row wraps: search and Add Site stay together on the first line, the other filters go below.
  const filterBar = hasSites ? (
    <div className="flex flex-wrap gap-2 mb-4 md:flex-nowrap">
      <div className="relative min-w-40 flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-500" />
        <Input
          placeholder={t("Filter by name...")}
          value={nameFilter}
          onChange={e => setNameFilter(e.target.value)}
          className="pl-9"
        />
      </div>
      {!isDesktop && addSite}
      {!isDesktop && renderTeamSelector("default")}
      {allTags.length > 0 && (
        <div className="w-[200px]">
          <MultiSelect
            options={allTags.map(tag => ({ value: tag, label: tag }))}
            value={selectedTags}
            onValueChange={setSelectedTags}
            placeholder={t("Filter by tags...")}
            searchPlaceholder={t("Search tags...")}
            emptyText={t("No tags found.")}
            className="border-neutral-150 dark:border-neutral-800"
          />
        </div>
      )}
      {(selecting || configurableSiteCount > 1) && (
        <Button
          variant="outline"
          className="hidden md:inline-flex"
          aria-pressed={selecting}
          onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
        >
          {selecting ? t("Done") : t("Select")}
        </Button>
      )}
      {isDesktop && addSite}
    </div>
  ) : null;

  const selectionBar =
    hasSites && selecting ? (
      <BulkSelectionBar
        selectedCount={selectedSites.length}
        matchingCount={matchingConfigurableSites.length}
        allMatchingSelected={allMatchingSelected}
        onToggleAllMatching={toggleAllMatching}
        onClear={() => setSelectedSiteIds(new Set())}
        onEdit={() => setBulkEdit(prev => ({ open: true, session: prev.session + 1 }))}
        onDone={stopSelecting}
      />
    ) : null;

  const siteCards = (
    <div className="flex flex-col gap-2">
      <SiteCards
        organizationId={activeOrganization?.id ?? ""}
        sites={
          paginatedSites?.map(site => ({
            ...site,
            tags: site.tags ?? [],
            canEditTags: site.permissions?.includes("sites:configure") ?? false,
          })) ?? []
        }
        allTags={allTags}
        onTagsUpdated={refetchSites}
        selectedTags={selectedTags}
        // While selecting, a click anywhere on a card picks it.
        onTagClick={selecting ? undefined : handleTagClick}
        selectedSiteIds={selecting ? selectedSiteIds : undefined}
        onToggleSelected={selecting ? toggleSiteSelected : undefined}
      />
      {hasSites && hasNoMatches ? (
        <Card className="p-6 flex flex-col items-center text-center">
          <CardTitle className="mb-2 text-xl">{t("No matching websites")}</CardTitle>
          <CardDescription>{t("Try adjusting your filters")}</CardDescription>
        </Card>
      ) : null}
      {hasNoSites && hasNoPlan && activeOrganization ? (
        <StartTrial organizationId={activeOrganization.id} onSiteCreated={refetchSites} />
      ) : null}
      {hasNoSites && !hasNoPlan ? (
        <Card className="p-6 flex flex-col items-center text-center">
          <CardTitle className="mb-2 text-xl">{t("No websites yet")}</CardTitle>
          <CardDescription className="mb-4">{t("Add your first website to start tracking analytics")}</CardDescription>
          <AddSite
            disabled={!canAddSites}
            disabledReason={cantAddSitesReason}
            trigger={
              <Button variant="success" disabled={!canAddSites}>
                <Plus className="h-4 w-4" />
                {t("Add Website")}
              </Button>
            }
          />
        </Card>
      ) : null}
    </div>
  );

  const pagination =
    hasSites && totalPages > 1 ? (
      <div className="mt-4">
        <Pagination
          page={safePage}
          pageCount={totalPages}
          totalItems={totalFiltered}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemName={t("websites")}
        />
      </div>
    ) : null;

  const content = (
    <>
      {hasNoOrganizations && <NoOrganization />}
      {sitesRequirePlan && activeOrganization ? (
        <PlanRequiredNotice organizationId={activeOrganization.id} returnPath="/" className="mb-4" />
      ) : null}
      {filterBar}
      {selectionBar}
      {siteCards}
      {pagination}
      <CreateOrganizationDialog
        open={createOrgDialogOpen}
        onOpenChange={setCreateOrgDialogOpen}
        onSuccess={handleOrganizationCreated}
      />
    </>
  );

  // Kept beside the layout rather than inside it: the two layouts are different
  // trees, and a sheet remounted by a window resize would lose an apply in progress.
  const bulkEditSheet = activeOrganization ? (
    <BulkEditSheet
      key={bulkEdit.session}
      open={bulkEdit.open}
      onOpenChange={open => setBulkEdit(prev => ({ ...prev, open }))}
      organizationId={activeOrganization.id}
      sites={selectedSites}
      onApplied={stopSelecting}
    />
  ) : null;

  if (!isDesktop) {
    return (
      <>
        <StandardPage>
          <div className="flex justify-between items-center my-4">
            <div>
              <OrganizationSelector />
            </div>
            {dateControls}
          </div>
          {content}
        </StandardPage>
        {bulkEditSheet}
      </>
    );
  }

  return (
    <>
      <div className="flex h-full">
        <AppSidebar />
        <NavigationSidebar />
        <StandardPage showSidebar={false}>
          <div className="flex justify-between items-center my-4">
            <div>{renderTeamSelector("sm")}</div>
            {dateControls}
          </div>
          {content}
        </StandardPage>
      </div>
      {bulkEditSheet}
    </>
  );
}
