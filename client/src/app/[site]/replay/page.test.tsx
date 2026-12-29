import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReplayStore } from "@/components/replay/replayStore";
import SessionReplayPage from "./page";

const first = "firstReplay_01";
const second = "otherReplay-02";
const mocks = vi.hoisted(() => ({ ids: [] as string[], mobile: false, url: vi.fn(), played: vi.fn() }));

vi.mock("@uidotdev/usehooks", () => ({
  useMeasure: () => [null, { width: 800, height: 600 }],
  useMediaQuery: () => mocks.mobile,
  useIntersectionObserver: () => [null, null],
}));
vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("next/navigation", () => ({ useParams: () => ({ site: "42" }) }));
vi.mock("@/hooks/useSetPageTitle", () => ({ useSetPageTitle: () => {} }));
vi.mock("@/hooks/useIsProduction", () => ({ useAppEnv: () => "production" }));
vi.mock("@/hooks/usePermissions", () => ({ useCanOnSite: () => true }));
vi.mock("@/hooks/useDateTimeFormat", () => ({ useDateTimeFormat: () => ({ formatRelative: () => "today" }) }));
vi.mock("@/lib/store", () => ({ getTimezone: () => "UTC" }));
vi.mock("@/components/DisabledOverlay", () => ({
  DisabledOverlay: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ui/scroll-area", () => ({ ScrollArea: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/Avatar", () => ({ Avatar: () => null, generateName: () => "Visitor" }));
vi.mock("@/components/IdentifiedBadge", () => ({ IdentifiedBadge: () => null }));
vi.mock("@/components/TooltipIcons/TooltipIcons", () => ({
  BrowserTooltipIcon: () => null,
  CountryFlagTooltipIcon: () => null,
  DeviceTypeTooltipIcon: () => null,
  OperatingSystemTooltipIcon: () => null,
}));
vi.mock("../components/SubHeader/SubHeader", () => ({ SubHeader: () => null }));
vi.mock("./components/EnableSessionReplay", () => ({ EnableSessionReplay: () => null }));
vi.mock("@/components/replay/ReplayBreadcrumbs", () => ({ ReplayBreadcrumbs: () => null }));
vi.mock("@/api/analytics/hooks/sessionReplay/useGetSessionReplays", () => ({
  useGetSessionReplays: () => {
    const data = mocks.ids.map(session_id => ({
      session_id,
      user_id: "visitor",
      page_url: "https://example.com/" + session_id,
      start_time: "2026-01-01 15:00:00",
      event_count: 2,
    }));
    return { data: { pages: [{ data }] } };
  },
}));
vi.mock("@/api/analytics/hooks/sessionReplay/useDeleteSessionReplay", () => ({
  useDeleteSessionReplay: () => ({
    mutateAsync: async ({ sessionId }: { sessionId: string }) => {
      mocks.ids = mocks.ids.filter(id => id !== sessionId);
    },
  }),
}));
vi.mock("@/api/analytics/hooks/sessionReplay/useGetSessionReplayEvents", () => ({
  useGetSessionReplayEvents: (_site: number, id: string) => {
    mocks.played(id);
    return id === "missingReplay1" ? { error: new Error("Session replay not found") } : { data: { events: [{ id }] } };
  },
}));
vi.mock("@/components/replay/player/ReplayPlayerControls", () => ({ ReplayPlayerControls: () => null }));
vi.mock("@/components/replay/player/ReplayPlayerTopbar", () => ({ ReplayPlayerTopbar: () => null }));
vi.mock("@/components/replay/player/ReplayPlayerCore", () => ({
  ReplayPlayerCore: ({ data }: { data: { events: { id: string }[] } }) => <output>{data.events[0].id}</output>,
}));
vi.mock("@/components/Sessions/ReplayDrawer", () => ({
  ReplayDrawer: ({
    open,
    sessionId,
    onOpenChange,
  }: {
    open: boolean;
    sessionId: string;
    onOpenChange: (open: boolean) => void;
  }) => (open ? <button onClick={() => onOpenChange(false)}>Close {sessionId}</button> : null),
}));

function openPage(search = "?filters=kept") {
  return render(
    <NuqsTestingAdapter searchParams={search} onUrlUpdate={mocks.url} hasMemory>
      <SessionReplayPage />
    </NuqsTestingAdapter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useReplayStore.setState({ sessionId: "" });
  mocks.ids = [first, second];
  mocks.mobile = false;
});
afterEach(cleanup);

describe("replay links", () => {
  it("adds only the selected recording to the existing query and restores it on refresh", async () => {
    const page = openPage();
    expect(screen.getByRole("status").textContent).toBe(first);
    expect(mocks.url).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("example.com/" + second));
    await waitFor(() => expect(mocks.url).toHaveBeenCalled());
    const search = mocks.url.mock.lastCall![0].queryString;
    expect(search).toBe("?filters=kept&replayId=" + second);
    page.unmount();
    useReplayStore.setState({ sessionId: "" });
    openPage(search);
    expect(screen.getByRole("status").textContent).toBe(second);
  });

  it.each([{ ids: [first] }, { ids: [] }])("keeps a linked replay outside the loaded list ($ids)", ({ ids }) => {
    mocks.ids = ids;
    useReplayStore.setState({ sessionId: first });
    openPage("?replayId=" + second);
    expect(screen.getByRole("status").textContent).toBe(second);
    expect(mocks.played).not.toHaveBeenCalledWith(first);
  });

  it("shows the player's error for an unavailable replay without playing the first row", () => {
    openPage("?replayId=missingReplay1");
    expect(screen.getByText(/Session replay not found/)).toBeTruthy();
    expect(mocks.played).not.toHaveBeenCalledWith(first);
  });

  it("ignores malformed identifiers and browses the current list", () => {
    openPage("?replayId=not+a+recording");
    expect(screen.getByRole("status").textContent).toBe(first);
    expect(mocks.played).not.toHaveBeenCalledWith("not a recording");
  });

  it("opens the linked recording on a phone and clears the link when closing the drawer", async () => {
    mocks.mobile = true;
    openPage("?filters=kept&replayId=" + second);
    fireEvent.click(screen.getByText("Close " + second));
    await waitFor(() => expect(mocks.url.mock.lastCall?.[0].queryString).toBe("?filters=kept"));
    fireEvent.keyDown(screen.getByText("example.com/" + first).closest('[role="button"]')!, { key: "Enter" });
    expect(screen.getByText("Close " + first)).toBeTruthy();
  });

  it("removes a deleted selection and falls back to the remaining recording", async () => {
    openPage("?filters=kept&replayId=" + second);
    fireEvent.click(screen.getAllByLabelText("Delete Session Replay")[1]);
    fireEvent.click(await screen.findByText("Delete"));
    await waitFor(() => expect(mocks.url.mock.lastCall?.[0].queryString).toBe("?filters=kept"));
    expect(screen.getByRole("status").textContent).toBe(first);
  });
});
