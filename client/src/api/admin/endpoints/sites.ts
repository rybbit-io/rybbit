import type { OrgRole, Permission } from "@rybbit/shared";
import { authedFetch } from "../../utils";

export type SiteType = "web" | "mobile";

export type SiteResponse = {
  id: string | null;
  siteId: number;
  name: string;
  type: SiteType | null;
  domain: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  organizationId: string | null;
  // Set while the site has no organization (created from the landing-page
  // domain input). Cleared on claim.
  claimExpiresAt?: string | null;
  public: boolean;
  embedEnabled?: boolean;
  saltUserIds: boolean;
  blockBots: boolean;
  firstPartyProxy?: boolean;
  isOwner: boolean;
  /** The viewer's role on this site; null for public and private-link viewers. */
  role: OrgRole | null;
  /** What that role allows here. Read through useSitePermissions, not directly. */
  permissions: Permission[];
  // Cloud only: the site collects nothing until its organization starts a trial or plan.
  requiresPlan?: boolean;
  // Analytics features
  sessionReplay?: boolean;
  webVitals?: boolean;
  trackErrors?: boolean;
  trackOutbound?: boolean;
  trackUrlParams?: boolean;
  trackUrlFragments?: boolean;
  trackInitialPageView?: boolean;
  trackSpaNavigation?: boolean;
  trackIp?: boolean;
  trackButtonClicks?: boolean;
  trackCopy?: boolean;
  trackFormInteractions?: boolean;
  tags?: string[];
};

export type GetSitesFromOrgResponse = {
  organization: {
    id: string;
    name: string;
    slug: string;
    logo: string | null;
    createdAt: string;
    metadata: string | null;
    stripeCustomerId: string | null;
    monthlyEventCount: number | null;
    overMonthlyLimit: boolean | null;
  } | null;
  /** The viewer's role in the organization and what it allows. */
  role: OrgRole | null;
  permissions: Permission[];
  sites: Array<{
    id: string | null;
    siteId: number;
    name: string;
    type: SiteType | null;
    domain: string;
    createdAt: string;
    updatedAt: string;
    createdBy: string;
    organizationId: string | null;
    public: boolean | null;
    saltUserIds: boolean | null;
    blockBots: boolean;
    firstPartyProxy?: boolean | null;
    // The rest of the site's settings row. Bulk editing reads these to show what
    // the selected sites have now and to work out what would change.
    sessionReplay?: boolean | null;
    webVitals?: boolean | null;
    trackErrors?: boolean | null;
    trackOutbound?: boolean | null;
    trackUrlParams?: boolean | null;
    trackUrlFragments?: boolean | null;
    trackInitialPageView?: boolean | null;
    trackSpaNavigation?: boolean | null;
    trackIp?: boolean | null;
    trackButtonClicks?: boolean | null;
    trackCopy?: boolean | null;
    trackFormInteractions?: boolean | null;
    excludedIPs?: string[] | null;
    excludedCountries?: string[] | null;
    excludedPaths?: string[] | null;
    excludedHostnames?: string[] | null;
    excludedUserAgents?: string[] | null;
    excludedASNs?: string[] | null;
    excludedQueryParams?: string[] | null;
    sessionsLast24Hours: number;
    isOwner: boolean;
    role: OrgRole;
    permissions: Permission[];
    tags?: string[] | null;
    teams?: { id: string; name: string }[];
    // Cloud only: the site collects nothing until its organization starts a trial or plan.
    requiresPlan?: boolean;
  }>;
  subscription: {
    monthlyEventCount: number;
    eventLimit: number;
    overMonthlyLimit: boolean;
    planName: string;
    status: string;
  };
};

export function fetchSitesFromOrg(organizationId: string) {
  return authedFetch<GetSitesFromOrgResponse>(`/organizations/${organizationId}/sites`);
}

export function addSite(
  domain: string,
  name: string,
  organizationId: string,
  settings?: {
    type?: SiteType;
    isPublic?: boolean;
    saltUserIds?: boolean;
    blockBots?: boolean;
    sessionReplay?: boolean;
    webVitals?: boolean;
    trackErrors?: boolean;
    trackOutbound?: boolean;
    trackUrlParams?: boolean;
    trackUrlFragments?: boolean;
    trackInitialPageView?: boolean;
    trackSpaNavigation?: boolean;
    trackButtonClicks?: boolean;
    trackCopy?: boolean;
    trackFormInteractions?: boolean;
  }
) {
  // Undefined values are dropped from the JSON body, so the server falls back
  // to its column defaults for anything not explicitly chosen.
  return authedFetch<{ siteId: number }>(`/organizations/${organizationId}/sites`, undefined, {
    method: "POST",
    data: {
      domain,
      name,
      type: settings?.type || "web",
      public: settings?.isPublic || false,
      saltUserIds: settings?.saltUserIds || false,
      blockBots: settings?.blockBots === undefined ? true : settings?.blockBots,
      sessionReplay: settings?.sessionReplay,
      webVitals: settings?.webVitals,
      trackErrors: settings?.trackErrors,
      trackOutbound: settings?.trackOutbound,
      trackUrlParams: settings?.trackUrlParams,
      trackUrlFragments: settings?.trackUrlFragments,
      trackInitialPageView: settings?.trackInitialPageView,
      trackSpaNavigation: settings?.trackSpaNavigation,
      trackButtonClicks: settings?.trackButtonClicks,
      trackCopy: settings?.trackCopy,
      trackFormInteractions: settings?.trackFormInteractions,
    },
    headers: {
      "Content-Type": "application/json",
    },
  });
}

export function deleteSite(siteId: number) {
  return authedFetch(`/sites/${siteId}`, undefined, {
    method: "DELETE",
  });
}

export function moveSite(siteId: number, organizationId: string) {
  return authedFetch<{ success: boolean; organizationId: string }>(`/sites/${siteId}/move`, undefined, {
    method: "PUT",
    data: { organizationId },
  });
}

// Consolidated function to update any site configuration
export function updateSiteConfig(
  siteId: number,
  config: {
    name?: string;
    type?: SiteType | null;
    domain?: string;
    public?: boolean;
    embedEnabled?: boolean;
    saltUserIds?: boolean;
    blockBots?: boolean;
    firstPartyProxy?: boolean;
    excludedIPs?: string[];
    excludedCountries?: string[];
    excludedPaths?: string[];
    excludedHostnames?: string[];
    excludedUserAgents?: string[];
    excludedASNs?: string[];
    excludedQueryParams?: string[];
    sessionReplay?: boolean;
    webVitals?: boolean;
    trackErrors?: boolean;
    trackOutbound?: boolean;
    trackUrlParams?: boolean;
    trackUrlFragments?: boolean;
    trackInitialPageView?: boolean;
    trackSpaNavigation?: boolean;
    trackIp?: boolean;
    trackButtonClicks?: boolean;
    trackCopy?: boolean;
    trackFormInteractions?: boolean;
    tags?: string[];
  }
) {
  return authedFetch(`/sites/${siteId}/config`, undefined, {
    method: "PUT",
    data: config,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

export function fetchSite(siteId: string | number) {
  return authedFetch<SiteResponse>(`/sites/${siteId}`);
}

export type SiteUsageResponse = {
  periodStart: string;
  daysInMonth: number;
  daysElapsed: number;
  siteEventsThisMonth: number;
  orgEventsThisMonth: number;
  /** null when self-hosted (no enforced limit) */
  orgEventLimit: number | null;
  /** Month-end projections from usage so far; null in the first day of the month */
  projectedSiteEvents: number | null;
  projectedOrgEvents: number | null;
};

export function fetchSiteUsage(siteId: number) {
  return authedFetch<SiteUsageResponse>(`/sites/${siteId}/usage`);
}

export function fetchSiteHasData(siteId: string) {
  return authedFetch<{ hasData: boolean }>(`/sites/${siteId}/has-data`);
}

export function fetchSiteIsPublic(siteId: string | number) {
  return authedFetch<{ isPublic: boolean }>(`/sites/${siteId}/is-public`);
}

export function uploadSiteIcon(siteId: number, icon: string) {
  return authedFetch<{ success: boolean }>(`/sites/${siteId}/icon`, undefined, {
    method: "PUT",
    data: { icon },
    headers: { "Content-Type": "application/json" },
  });
}

export function deleteSiteIcon(siteId: number) {
  return authedFetch<{ success: boolean }>(`/sites/${siteId}/icon`, undefined, {
    method: "DELETE",
  });
}

export type UnclaimedSiteResponse = {
  id: string | null;
  siteId: number;
  domain: string;
  privateLinkKey: string;
  claimExpiresAt: string;
};

/** Creates an owner-less site for a domain. No session required. */
export function createUnclaimedSite(domain: string) {
  return authedFetch<UnclaimedSiteResponse>("/sites/unclaimed", undefined, {
    method: "POST",
    data: { domain },
  });
}

/** Moves an unclaimed site into the caller's organization. Requires a session. */
export function claimSite(siteId: number | string, privateLinkKey: string, organizationId: string) {
  return authedFetch<{ id: string | null; siteId: number; domain: string; organizationId: string }>(
    `/sites/${siteId}/claim`,
    undefined,
    {
      method: "POST",
      data: { privateLinkKey, organizationId },
    }
  );
}
