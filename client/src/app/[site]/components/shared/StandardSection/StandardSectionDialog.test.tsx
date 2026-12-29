import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MetricResponse } from "@/api/analytics/endpoints";

const mocks = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("@uidotdev/usehooks", () => ({
  useDebounce: (value: unknown) => value,
  useIntersectionObserver: () => [() => {}, null],
}));
vi.mock("@/lib/store", () => ({ addFilter: vi.fn() }));
vi.mock("@/components/ui/responsive-dialog", () => ({}));
vi.mock("@/api/analytics/hooks/useGetMetric", () => ({
  useInfiniteMetric: () => ({ data: { pages: [{ data: mocks.rows, totalCount: mocks.rows.length }] } }),
}));

import { StandardSectionDialogBody } from "./StandardSectionDialog";

const page = (value: string, count: number, time: number | null): MetricResponse => ({
  value,
  count,
  percentage: 0,
  pageviews: count,
  pageviews_percentage: 0,
  time_on_page_seconds: time,
  bounce_rate: 0,
});

const value = (item: MetricResponse) => item.value;

function renderRows(rows: MetricResponse[]) {
  mocks.rows = rows;
  render(
    <StandardSectionDialogBody
      title="Pages"
      getKey={value}
      getLabel={value}
      getValue={value}
      filterParameter="pathname"
    />
  );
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

describe("StandardSectionDialogBody durations", () => {
  it("shows a dash for a page with no time on page and sorts it last both ways", () => {
    renderRows([page("/exit", 9, null), page("/slow", 5, 90), page("/instant", 3, 0)]);

    expect(durations()).toEqual([
      ["/exit", "—"],
      ["/slow", "1m 30s"],
      ["/instant", "0s"],
    ]);
    fireEvent.click(screen.getByText("Duration"));
    expect(durations().map(([page]) => page)).toEqual(["/slow", "/instant", "/exit"]);
    fireEvent.click(screen.getByText("Duration"));
    expect(durations().map(([page]) => page)).toEqual(["/instant", "/slow", "/exit"]);
  });

  it("has no Duration column when no page has a time, as on Exit Pages", () => {
    renderRows([page("/exit", 9, null)]);

    expect(headers()).not.toContain("Duration");
    expect(headers()).toContain("Bounce Rate");
  });

  it("keeps the column while a search matches only pages without a time", () => {
    renderRows([page("/exit", 9, null), page("/slow", 5, 90)]);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "exit" } });

    expect(durations()).toEqual([["/exit", "—"]]);
  });
});
