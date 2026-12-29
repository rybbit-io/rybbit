import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import SiteLayout from "./layout";

const view = vi.hoisted(() => ({ width: 1280, embed: false, hideSidebar: false, replace: vi.fn() }));
vi.mock("@uidotdev/usehooks", () => ({ useWindowSize: () => ({ width: view.width }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace: view.replace }),
}));
vi.mock("next-intl", () => ({
  useExtracted: () => (message: string, values?: { name: string }) => message.replace("{name}", values?.name ?? ""),
}));
vi.mock("./utils", () => ({ useEmbedPageOptions: () => view, useEmbedablePage: () => view.embed }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ site: "42", privateKey: null }) }));
vi.mock("@/lib/urlParams", () => ({ useSyncStateWithUrl: () => {} }));
vi.mock("@/lib/auth", () => ({ authClient: { useSession: () => ({}), useActiveOrganization: () => ({}) } }));
vi.mock("@/lib/subscription/useStripeSubscription", () => ({ useStripeSubscription: () => ({}) }));
vi.mock("@/api/admin/hooks/useSites", () => ({ useGetSite: () => ({}) }));
vi.mock("@/app/admin/hooks/useAdminPermission", () => ({ useAdminPermission: () => ({}) }));
vi.mock("@/hooks/useSignout", () => ({ useSignout: () => vi.fn() }));
vi.mock("../components/Footer", () => ({ Footer: () => null }));
vi.mock("./components/Header/Header", () => ({ Header: () => null }));
vi.mock("./components/Sidebar/Sidebar", () => ({ Sidebar: () => <nav>Site pages</nav> }));

const dashboard = (
  <TooltipProvider>
    <SiteLayout>
      <input aria-label="Filter" />
    </SiteLayout>
  </TooltipProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(view, { width: 1280, embed: false, hideSidebar: false });
  window.history.replaceState(null, "", "/42/events?filters=kept");
});
afterEach(cleanup);

describe("site sidebar", () => {
  it("collapses and restores the navigation without losing the current page or filters", () => {
    render(dashboard);
    const toggle = screen.getByRole("button", { name: "Collapse Rybbit Sidebar" });
    const navigation = screen.getByRole("navigation");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)?.contains(navigation)).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "checkout" } });
    fireEvent.click(toggle);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("button", { name: "Expand Rybbit Sidebar" })).toBe(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByRole("navigation")).toBe(navigation);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByDisplayValue("checkout")).toBeTruthy();
    expect(window.location.pathname + window.location.search).toBe("/42/events?filters=kept");
    expect(view.replace).not.toHaveBeenCalled();
  });

  it("leaves the mobile layout to its drawer", () => {
    view.width = 767;
    render(dashboard);
    expect(screen.queryByRole("button", { name: /Sidebar/ })).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it.each([false, true])("leaves the embed's hideSidebar=%s in control", hideSidebar => {
    Object.assign(view, { embed: true, hideSidebar });
    render(dashboard);
    expect(screen.queryByRole("button", { name: /Sidebar/ })).toBeNull();
    expect(!!screen.queryByRole("navigation")).toBe(!hideSidebar);
    if (hideSidebar) expect(view.replace).toHaveBeenCalledWith("/42/main?filters=kept");
    else expect(view.replace).not.toHaveBeenCalled();
  });
});
