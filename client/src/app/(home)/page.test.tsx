import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import Home from "./page";

const mocks = vi.hoisted(() => ({ width: 1280, can: true }));

vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@uidotdev/usehooks", () => ({ useWindowSize: () => ({ width: mocks.width, height: 800 }) }));
vi.mock("@/api/admin/endpoints", () => ({ addSite: vi.fn() }));
vi.mock("@/api/admin/hooks/useOrganizations", () => ({
  useUserOrganizations: () => ({ data: [{ id: "org_1" }], isLoading: false, refetch: vi.fn() }),
}));
vi.mock("@/api/admin/hooks/useSites", () => ({
  useGetSitesFromOrg: () => ({
    data: { sites: [{ siteId: 1, name: "example.com", domain: "example.com" }] },
    isLoading: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/api/admin/hooks/useTeams", () => ({ useTeams: () => ({ data: { teams: [] } }) }));
vi.mock("@/hooks/usePermissions", () => ({ useOrgPermissions: () => ({ can: () => mocks.can }) }));
vi.mock("@/hooks/useSetPageTitle", () => ({ useSetPageTitle: () => {} }));
vi.mock("@/lib/auth", () => ({
  authClient: { useActiveOrganization: () => ({ data: { id: "org_1" }, isPending: false }) },
}));
vi.mock("@/lib/const", async importOriginal => ({ ...(await importOriginal<object>()), IS_CLOUD: false }));
vi.mock("@/lib/subscription/useStripeSubscription", () => ({
  useStripeSubscription: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("@/lib/urlParams", () => ({ useSyncStateWithUrl: () => {} }));
vi.mock("@/components/AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/CreateOrganizationDialog", () => ({ CreateOrganizationDialog: () => null }));
vi.mock("@/components/DateSelector/DateSelector", () => ({ DateSelector: () => null }));
vi.mock("@/components/OrganizationSelector", () => ({ OrganizationSelector: () => null }));
vi.mock("@/components/sidebar/NavigationSidebar", () => ({ NavigationSidebar: () => null }));
vi.mock("@/components/StandardPage", () => ({
  StandardPage: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/TeamSelector", () => ({ TeamSelector: () => null }));
vi.mock("../components/PlanRequired", () => ({ PlanRequiredNotice: () => null, useCheckoutReturn: () => false }));
vi.mock("./bulkEdit/BulkEditSheet", () => ({ BulkEditSheet: () => null }));
vi.mock("./SiteCards", () => ({ SiteCards: () => null }));
vi.mock("./StartTrial", () => ({ StartTrial: () => null }));

afterEach(() => {
  cleanup();
  mocks.width = 1280;
  mocks.can = true;
});

const renderHome = () => render(<Home />, { wrapper: TooltipProvider });
const addSiteButton = () => screen.getByRole("button", { name: "Add Site" }) as HTMLButtonElement;

describe("Home", () => {
  it("offers Add Site on a phone when the organization already has sites", () => {
    mocks.width = 393;
    renderHome();

    expect(addSiteButton().disabled).toBe(false);
    // jsdom has no stylesheet, so a button inside a `hidden` wrapper still has a role: look for the class.
    expect(addSiteButton().closest(".hidden")).toBeNull();
  });

  it("offers Add Site once on a desktop", () => {
    renderHome();

    expect(addSiteButton().disabled).toBe(false);
  });

  it("keeps Add Site disabled on a phone for a member who can't add sites", () => {
    mocks.width = 393;
    mocks.can = false;
    renderHome();

    expect(addSiteButton().disabled).toBe(true);
    expect(addSiteButton().closest(".hidden")).toBeNull();
  });
});
