import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MetricResponse } from "@/api/analytics/endpoints";

const mocks = vi.hoisted(() => ({ rowsBySite: {} as Record<number, unknown[]> }));

vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("@/api/analytics/analyticsRequest", () => ({
  buildAnalyticsRequest: ({ path, params }: { path: string; params: object }) => ({ path, params }),
  fetchAnalytics: async (siteId: number) => ({ data: mocks.rowsBySite[siteId], totalCount: 0 }),
}));
vi.mock("../../hooks/useRollupQueryContext", async importOriginal => ({
  ...(await importOriginal<typeof import("../../hooks/useRollupQueryContext")>()),
  useRollupQueryContext: () => ({}),
}));
vi.mock("@/components/ui/responsive-dialog", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveDialog: Passthrough,
    ResponsiveDialogContent: Passthrough,
    ResponsiveDialogHeader: Passthrough,
    ResponsiveDialogTitle: Passthrough,
  };
});

import { RollupSectionDialog } from "./RollupSectionDialog";

const page = (value: string, count: number, time: number | null, timed: number): MetricResponse => ({
  value,
  count,
  percentage: 0,
  pageviews: count,
  pageviews_percentage: 0,
  time_on_page_seconds: time,
  timed_pageviews: timed,
  bounce_rate: 0,
});

async function renderRows(rowsBySite: Record<number, MetricResponse[]>) {
  mocks.rowsBySite = rowsBySite;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RollupSectionDialog
        title="Pages"
        filterParameter="pathname"
        siteIds={Object.keys(rowsBySite).map(Number)}
        getLabel={item => item.value}
        getValue={item => item.value}
        expanded
        close={() => {}}
      />
    </QueryClientProvider>
  );
  await screen.findByRole("table");
}

const headers = () => screen.getAllByRole("columnheader").map(cell => cell.textContent);
const durations = () => {
  expect(headers()).toContain("Duration");
  const column = headers().indexOf("Duration");
  return screen
    .getAllByRole("row")
    .slice(1)
    .map(row => [row.children[0].textContent, row.children[column].textContent]);
};

afterEach(cleanup);

describe("RollupSectionDialog durations", () => {
  it("averages a page across sites over its timed views only", async () => {
    await renderRows({
      // 10 views but one timed at 100s; 2 views, both timed, at 10s: (100 + 10 + 10) / 3 = 40s.
      1: [page("/a", 10, 100, 1)],
      2: [page("/a", 2, 10, 2)],
      // Only ever an exit here, so this site must not pull the average down.
      3: [page("/a", 50, null, 0)],
    });

    expect(durations()).toEqual([["/a", "40s"]]);
  });

  it("shows a dash for a page with no timed view and sorts it last both ways", async () => {
    await renderRows({ 1: [page("/exit", 9, null, 0), page("/slow", 5, 90, 5), page("/instant", 3, 0, 3)] });

    expect(durations()).toEqual([
      ["/exit", "—"],
      ["/slow", "1m 30s"],
      ["/instant", "0s"],
    ]);
    fireEvent.click(screen.getByText("Duration"));
    expect(durations().map(([value]) => value)).toEqual(["/slow", "/instant", "/exit"]);
    fireEvent.click(screen.getByText("Duration"));
    expect(durations().map(([value]) => value)).toEqual(["/instant", "/slow", "/exit"]);
  });

  it("has no Duration column when no page has a time, as on Exit Pages", async () => {
    await renderRows({ 1: [page("/exit", 9, null, 0)] });

    expect(headers()).not.toContain("Duration");
    expect(headers()).toContain("Bounce Rate");
  });
});
