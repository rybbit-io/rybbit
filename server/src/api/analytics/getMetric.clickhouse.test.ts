import { createClient } from "@clickhouse/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Run against any ClickHouse using CLICKHOUSE_TEST_URL and optional
// CLICKHOUSE_TEST_USER / CLICKHOUSE_TEST_PASSWORD. Every query supplies its own
// events CTE: no tables, migrations or production data are needed.
vi.mock("../../db/clickhouse/clickhouse.js", () => ({ clickhouse: {} }));
vi.mock("../../db/postgres/postgres.js", () => ({ db: {} }));

import { buildMetricQuery } from "./getMetric.js";
import { buildPagesQuery, pagesQuerySchema } from "./getPages.js";
import { buildPageTitlesQuery } from "./getPageTitles.js";
import { FilterParameter } from "./types.js";

// time, session, path
const events: [string, string, string][] = [
  // Nine visits that open /a and leave, and one that reads it for 100s and goes on to /b.
  ...Array.from({ length: 9 }, (_, i): [string, string, string] => [`2026-09-10 08:0${i}:00.000`, `bounce${i}`, "/a"]),
  ["2026-09-10 09:00:00.000", "s1", "/a"],
  ["2026-09-10 09:01:40.000", "s1", "/b"],
  // 20s and 40s on /c, then a third view of it that ends the session.
  ["2026-09-10 10:00:00.000", "s2", "/c"],
  ["2026-09-10 10:00:20.000", "s2", "/c"],
  ["2026-09-10 10:01:00.000", "s2", "/c"],
  // 40 minutes on /d is capped at 30.
  ["2026-09-10 11:00:00.000", "s3", "/d"],
  ["2026-09-10 11:40:00.000", "s3", "/b"],
  // Two views within one second, stored in reverse: /e really took 0s, /f is the exit.
  ["2026-09-10 12:00:00.900", "s4", "/f"],
  ["2026-09-10 12:00:00.100", "s4", "/e"],
];
const fixture = `WITH events AS (SELECT * FROM values(
  'site_id Int32, timestamp DateTime(\\'UTC\\'), timestamp_ms DateTime64(3, \\'UTC\\'), session_id String, hostname String, pathname String, page_title String, type String',
  ${events.map(([time, session, path]) => `(1, '${time.slice(0, 19)}', '${time}', '${session}', 'example.com', '${path}', 'Title ${path}', 'pageview')`).join(",")}
))`;

const day = { start_date: "2026-09-10", end_date: "2026-09-10", time_zone: "UTC", filters: "" };

describe.skipIf(!process.env.CLICKHOUSE_TEST_URL)("Time on page: ClickHouse results", () => {
  let client: ReturnType<typeof createClient>;

  beforeAll(() => {
    client = createClient({
      url: process.env.CLICKHOUSE_TEST_URL,
      username: process.env.CLICKHOUSE_TEST_USER || "default",
      password: process.env.CLICKHOUSE_TEST_PASSWORD || "",
      compression: { request: false, response: false },
      clickhouse_settings: { readonly: "2", max_threads: 2, max_execution_time: 10 },
    });
  });
  afterAll(async () => {
    await client.close();
  });

  async function run(query: string) {
    const sql = query.replace(/^\s*WITH\b/, `${fixture},`);
    const result = await client.query({ query: sql, query_params: { siteId: 1 }, format: "JSONEachRow" });
    return result.json<Record<string, unknown>>();
  }

  /** value -> [average seconds, views the average is over] */
  async function metric(parameter: FilterParameter) {
    const rows = await run(buildMetricQuery({ ...day, parameter }, 1));
    return Object.fromEntries(rows.map(row => [row.value, [row.time_on_page_seconds, Number(row.timed_pageviews)]]));
  }

  it("averages a page's time over the views that were followed by another", async () => {
    expect(await metric("pathname")).toEqual({
      "/a": [100, 1],
      "/b": [null, 0],
      "/c": [30, 2],
      "/d": [1800, 1],
      "/e": [0, 1],
      "/f": [null, 0],
    });
  });

  it("leaves one-page visits out of an entry page's time", async () => {
    expect(await metric("entry_page")).toEqual({
      "/a": [100, 1],
      "/c": [20, 1],
      "/d": [1800, 1],
      "/e": [0, 1],
    });
  });

  it("has no time on page for exit pages, which are always the last view", async () => {
    expect(await metric("exit_page")).toEqual({
      "/a": [null, 0],
      "/b": [null, 0],
      "/c": [null, 0],
      "/f": [null, 0],
    });
  });

  it("gives page titles the same figures", async () => {
    const rows = await run(buildPageTitlesQuery(day, 1));
    expect(Object.fromEntries(rows.map(row => [row.value, row.time_on_page_seconds]))).toEqual({
      "Title /a": 100,
      "Title /b": null,
      "Title /c": 30,
      "Title /d": 1800,
      "Title /e": 0,
      "Title /f": null,
    });
  });

  it("agrees with the Pages report", async () => {
    const pages = await run(buildPagesQuery(day, pagesQuerySchema.parse({}), 1).query);
    const main = await metric("pathname");
    expect(pages).toHaveLength(6);
    for (const page of pages) {
      expect([page.key, page.time_on_page_seconds]).toEqual([page.key, main[page.key as string][0]]);
    }
  });
});
