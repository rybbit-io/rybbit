import { ClickHouseError } from "@clickhouse/client";
import Fastify, { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  getOrganizationSitesForCaller: vi.fn(),
  isQueryUserIsolated: vi.fn(async () => true),
}));
vi.mock("../../db/clickhouse/clickhouse.js", () => ({ clickhouseQuery: { query: mocks.query } }));
vi.mock("../../db/clickhouse/queryUser.js", async importOriginal => ({
  ...(await importOriginal<typeof import("../../db/clickhouse/queryUser.js")>()),
  isQueryUserIsolated: mocks.isQueryUserIsolated,
}));
vi.mock("../../lib/auth-utils.js", () => ({ getOrganizationSitesForCaller: mocks.getOrganizationSitesForCaller }));

import { extractSql } from "./generateCustomQuery.js";
import { runCustomQuery } from "./runCustomQuery.js";
import { runDashboardCardQuery } from "./runDashboardCardQuery.js";

let app: FastifyInstance;

beforeEach(async () => {
  vi.resetAllMocks();
  mocks.getOrganizationSitesForCaller.mockResolvedValue([{ siteId: 1, organizationId: "org-1" }]);
  mocks.isQueryUserIsolated.mockResolvedValue(true);
  app = Fastify();
  app.post<{ Params: { organizationId: string }; Body: unknown }>(
    "/organizations/:organizationId/query",
    runCustomQuery
  );
  app.post<{ Params: { siteId: string }; Body: unknown }>("/sites/:siteId/run-card", runDashboardCardQuery);
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

describe.each(["/organizations/org-1/query", "/sites/1/run-card"])("custom SQL response at %s", url => {
  const request = () => app.inject({ method: "POST", url, payload: { query: "SELECT count() FROM scoped_events" } });

  it.each(["query", "json"])("returns an actionable SDK timeout raised during %s", async stage => {
    const error = new ClickHouseError({
      code: "159",
      type: "TIMEOUT_EXCEEDED",
      message: "Timeout exceeded: elapsed 60040 ms, maximum: 60000 ms.",
    });
    if (stage === "query") {
      mocks.query.mockRejectedValue(error);
    } else {
      mocks.query.mockResolvedValue({
        json: async () => {
          throw error;
        },
      });
    }

    const response = await request();
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "Query exceeded the 60-second time limit. Try a shorter date range or simplify the query.",
    });
  });

  it("returns the SQL error instead of a generic failure", async () => {
    mocks.query.mockRejectedValue(
      new ClickHouseError({
        code: "47",
        type: "UNKNOWN_IDENTIFIER",
        message: "Unknown expression identifier 'missing_column'",
      })
    );

    const response = await request();
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Unknown expression identifier 'missing_column'" });
  });

  it("sends the caller's site ids for the rybbit_query row policy", async () => {
    mocks.query.mockResolvedValue({ query_id: "test-query", json: async () => [] });
    await request();
    expect(mocks.query).toHaveBeenCalledWith(
      expect.objectContaining({
        http_headers: { "X-Rybbit-Site-Ids": "[1]" },
        query_params: expect.objectContaining({ siteIds: [1] }),
      })
    );
  });

  it("refuses to run while the query user's row policy is unverified", async () => {
    mocks.isQueryUserIsolated.mockResolvedValue(false);
    const response = await request();
    expect(response.statusCode).toBe(503);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("reports the 60-second execution limit for successful queries", async () => {
    mocks.query.mockResolvedValue({ query_id: "test-query", json: async () => [{ count: 1 }] });
    const response = await request();
    expect(response.statusCode).toBe(200);
    expect(response.json().meta).toEqual({
      queryId: "test-query",
      rowCount: 1,
      maxExecutionTimeSeconds: 60,
      maxRows: 1000,
    });
  });
});

// The regex extractSql used before it became an indexOf scan. Kept as the
// oracle: both must return the same SQL for every completion.
function legacyExtractSql(content: string) {
  const trimmed = content.trim();
  const fencedSql = trimmed.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  const sql = fencedSql?.[1] ?? trimmed;
  return sql
    .replace(/^sql\s*:/i, "")
    .trim()
    .replace(/;+$/g, "")
    .trim();
}

describe("extractSql fence handling", () => {
  it.each([
    ["plain SQL", "SELECT 1"],
    ["sql fence", "```sql\nSELECT 1\n```"],
    ["untagged fence", "```\nSELECT 1\n```"],
    ["uppercase tag", "```SQL\nSELECT 1;\n```"],
    ["prose around the fence", "Here you go:\n```sql\nSELECT 1\n```\nHope that helps."],
    ["two fences, first wins", "```sql\nSELECT 1\n```\n```sql\nSELECT 2\n```"],
    ["empty fence", "``````"],
    ["empty tagged fence", "```sql```"],
    ["tag fused to the query", "```sqlSELECT 1```"],
    ["unclosed fence", "```sql\nSELECT 1"],
    ["four backticks, no closing fence", "````\nSELECT 1"],
    ["fence closer shares no backticks with opener", "```SELECT 1``"],
    ["sql: prefix without a fence", "sql: SELECT 1;"],
    ["sql: prefix inside a fence", "```\nsql: SELECT 1\n```"],
    ["unicode whitespace after the tag", "```sql\u00a0\u2003SELECT 1```"],
    ["only whitespace", "   \n  "],
  ])("matches the previous regex: %s", (_name, input) => {
    expect(extractSql(input)).toBe(legacyExtractSql(input));
  });

  it("returns the fenced query for the common shapes", () => {
    expect(extractSql("```sql\nSELECT 1\n```")).toBe("SELECT 1");
    expect(extractSql("Sure:\n```\nSELECT 2;\n```\nDone")).toBe("SELECT 2");
    expect(extractSql("```sql\nSELECT 3")).toBe("```sql\nSELECT 3");
  });

  it("matches the previous regex on every short string over a fence-heavy alphabet", () => {
    const alphabet = ["`", "```", "sql", "SQL", " ", "\n", "x", ";", ":"];
    let level = [""];
    const inputs: string[] = [""];
    for (let length = 0; length < 5; length++) {
      level = level.flatMap(prefix => alphabet.map(piece => prefix + piece));
      inputs.push(...level);
    }
    expect(inputs.length).toBeGreaterThan(5000);
    for (const input of inputs) {
      expect(extractSql(input), JSON.stringify(input)).toBe(legacyExtractSql(input));
    }
  });

  // No wall-clock assertion (it flakes on a loaded runner); the explicit test timeout is only a coarse guard against a hang.
  it("parses an unclosed fence followed by 50k spaces in linear time", { timeout: 2_000 }, () => {
    const input = "```" + " ".repeat(50_000) + "x";
    expect(extractSql(input)).toBe(input);
  });
});
