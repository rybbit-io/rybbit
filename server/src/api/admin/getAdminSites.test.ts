import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

interface ArtificialEvent {
  site_id: number;
  timestamp: string;
}

interface ArtificialHourlyRow {
  site_id: number;
  event_hour: string;
  event_count: number;
}

const FIXED_NOW = "2026-12-18T02:30:45.000Z";

const state = vi.hoisted(() => ({
  isCloud: false,
  clickhouseError: null as Error | null,
  executedQueries: [] as string[],
  events: [] as ArtificialEvent[],
  hourlyRows: [] as ArtificialHourlyRow[],
}));

function parseUtcSqlInstant(sqlInstant: string): number {
  return Date.parse(`${sqlInstant.replace(" ", "T")}Z`);
}

function evaluateSimulatedClickhouseQuery(query: string) {
  state.executedQueries.push(query);

  if (state.clickhouseError) {
    throw state.clickhouseError;
  }

  const tableMatch = query.match(/\bFROM\s+([a-zA-Z0-9_]+)/i);
  const table = tableMatch?.[1];

  if (table === "hourly_events_by_site_mv_target") {
    if (!state.isCloud) {
      throw new Error(
        `ClickHouseError: Unknown table expression identifier 'hourly_events_by_site_mv_target' in scope ${query.replace(/\s+/g, " ").trim()}`
      );
    }

    const startMatch = query.match(/event_hour\s*>=\s*toDateTime\('([^']+)',\s*'UTC'\)/);
    const endMatch = query.match(/event_hour\s*<=\s*toDateTime\('([^']+)',\s*'UTC'\)/);
    if (!startMatch || !endMatch) {
      throw new Error(`Expected explicit UTC event_hour bounds in query: ${query}`);
    }

    const startMs = parseUtcSqlInstant(startMatch[1]);
    const endMs = parseUtcSqlInstant(endMatch[1]);
    const totals = new Map<number, number>();

    for (const row of state.hourlyRows) {
      const hourMs = Date.parse(row.event_hour);
      if (hourMs >= startMs && hourMs <= endMs) {
        totals.set(row.site_id, (totals.get(row.site_id) ?? 0) + row.event_count);
      }
    }

    return Array.from(totals.entries()).map(([site_id, total_events]) => ({
      site_id: String(site_id),
      total_events,
    }));
  }

  if (table === "events") {
    const startMatch = query.match(/timestamp\s*>=\s*toDateTime\('([^']+)',\s*'UTC'\)/);
    const endMatch = query.match(/timestamp\s*<=\s*toDateTime\('([^']+)',\s*'UTC'\)/);
    if (!startMatch || !endMatch) {
      throw new Error(`Expected explicit UTC timestamp bounds in query: ${query}`);
    }

    const countIfMatch = query.match(/countIf\(\s*timestamp\s*>=\s*toDateTime\('([^']+)',\s*'UTC'\)\s*\)/);
    const whereStartMatch = query.match(/WHERE[\s\S]*?timestamp\s*>=\s*toDateTime\('([^']+)',\s*'UTC'\)/i);
    if (!whereStartMatch) {
      throw new Error(`Expected explicit UTC WHERE lower bound in query: ${query}`);
    }

    const whereStartMs = parseUtcSqlInstant(whereStartMatch[1]);
    const endMs = parseUtcSqlInstant(endMatch[1]);

    if (countIfMatch) {
      const recentStartMs = parseUtcSqlInstant(countIfMatch[1]);
      const counts = new Map<number, { events24h: number; events30d: number }>();

      for (const row of state.events) {
        const tsMs = Date.parse(row.timestamp);
        if (tsMs >= whereStartMs && tsMs <= endMs) {
          const entry = counts.get(row.site_id) ?? { events24h: 0, events30d: 0 };
          entry.events30d += 1;
          if (tsMs >= recentStartMs) {
            entry.events24h += 1;
          }
          counts.set(row.site_id, entry);
        }
      }

      // ClickHouse serializes UInt64 aggregates (count/countIf) as JSON strings in JSONEachRow.
      return Array.from(counts.entries()).map(([site_id, entry]) => ({
        site_id,
        events_24h: String(entry.events24h),
        events_30d: String(entry.events30d),
      }));
    }

    const totals = new Map<number, number>();
    for (const row of state.events) {
      const tsMs = Date.parse(row.timestamp);
      if (tsMs >= whereStartMs && tsMs <= endMs) {
        totals.set(row.site_id, (totals.get(row.site_id) ?? 0) + 1);
      }
    }

    return Array.from(totals.entries()).map(([site_id, total_events]) => ({
      site_id: String(site_id),
      total_events: String(total_events),
    }));
  }

  throw new Error(`Unexpected ClickHouse table in query: ${query}`);
}

vi.mock("../../db/postgres/postgres.js", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const schema = await import("../../db/postgres/schema.js");
  const client = new PGlite();
  return { db: drizzle(client, { schema }), sql: client };
});

vi.mock("../../db/clickhouse/clickhouse.js", () => ({
  clickhouse: {
    query: vi.fn(async ({ query }: { query: string }) => {
      const rows = evaluateSimulatedClickhouseQuery(query);
      return { json: async () => rows };
    }),
  },
}));

vi.mock("../../lib/const.js", async importOriginal => {
  const actual = await importOriginal<typeof import("../../lib/const.js")>();
  return {
    ...actual,
    get IS_CLOUD() {
      return state.isCloud;
    },
  };
});

vi.mock("../../services/admin/subscriptionService.js", () => ({
  getOrganizationSubscriptions: vi.fn(async (orgs: Array<{ id: string }>) => {
    const map = new Map<string, { planName: string; status: string }>();
    for (const org of orgs) {
      map.set(
        org.id,
        org.id === "org_pro" ? { planName: "pro1m", status: "active" } : { planName: "free", status: "free" }
      );
    }
    return map;
  }),
}));

import { sql as pgClient } from "../../db/postgres/postgres.js";
import { getAdminSites } from "./getAdminSites.js";

const DDL = `
CREATE TABLE "organization" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "logo" text,
  "createdAt" timestamp NOT NULL,
  "metadata" text,
  "stripeCustomerId" text,
  "monthlyEventCount" integer DEFAULT 0,
  "overMonthlyLimit" boolean DEFAULT false,
  "approachingLimitNotifiedPeriodStart" text,
  "planOverride" text,
  "custom_plan" jsonb
);
CREATE TABLE "user" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE
);
CREATE TABLE "member" (
  "id" text PRIMARY KEY NOT NULL,
  "organizationId" text NOT NULL,
  "userId" text NOT NULL,
  "role" text NOT NULL,
  "createdAt" timestamp NOT NULL DEFAULT now(),
  "has_restricted_site_access" boolean NOT NULL DEFAULT false
);
CREATE TABLE "sites" (
  "id" text,
  "site_id" serial PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "type" text,
  "domain" text NOT NULL,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now(),
  "created_by" text,
  "organization_id" text,
  "public" boolean DEFAULT false,
  "embed_enabled" boolean DEFAULT false,
  "saltUserIds" boolean DEFAULT false,
  "blockBots" boolean NOT NULL DEFAULT true,
  "first_party_proxy" boolean DEFAULT false,
  "excluded_ips" jsonb DEFAULT '[]',
  "excluded_countries" jsonb DEFAULT '[]',
  "excluded_paths" jsonb DEFAULT '[]',
  "excluded_hostnames" jsonb DEFAULT '[]',
  "excluded_user_agents" jsonb DEFAULT '[]',
  "excluded_asns" jsonb DEFAULT '[]',
  "excluded_query_params" jsonb DEFAULT '[]',
  "sessionReplay" boolean DEFAULT false,
  "webVitals" boolean DEFAULT false,
  "trackErrors" boolean DEFAULT false,
  "trackOutbound" boolean DEFAULT true,
  "trackUrlParams" boolean DEFAULT true,
  "trackUrlFragments" boolean DEFAULT false,
  "trackInitialPageView" boolean DEFAULT true,
  "trackSpaNavigation" boolean DEFAULT true,
  "trackIp" boolean DEFAULT false,
  "trackButtonClicks" boolean DEFAULT false,
  "trackCopy" boolean DEFAULT false,
  "trackFormInteractions" boolean DEFAULT false,
  "api_key" text,
  "private_link_key" text,
  "tags" jsonb DEFAULT '[]',
  "detected_platform" text,
  "claim_expires_at" timestamp
);
CREATE TABLE "goals" (
  "goal_id" serial PRIMARY KEY NOT NULL,
  "site_id" integer NOT NULL,
  "name" text,
  "goal_type" text NOT NULL,
  "config" jsonb NOT NULL,
  "created_at" timestamp DEFAULT now()
);
CREATE TABLE "funnels" (
  "report_id" serial PRIMARY KEY NOT NULL,
  "site_id" integer,
  "user_id" text,
  "data" jsonb,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
`;

function replyStub() {
  const reply: any = { statusCode: 200 };
  reply.status = (code: number) => {
    reply.statusCode = code;
    return reply;
  };
  reply.send = (body: unknown) => {
    reply.body = body;
    return reply;
  };
  return reply;
}

function requestStub() {
  return {
    params: {},
    query: {},
    body: {},
    user: { id: "system_admin" },
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
  } as any;
}

beforeAll(async () => {
  await (pgClient as any).exec(DDL);
});

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(FIXED_NOW));
  vi.clearAllMocks();

  state.isCloud = false;
  state.clickhouseError = null;
  state.executedQueries = [];

  // Artificial events spanning exact UTC boundaries around 2026-12-18T02:30:45Z:
  //   - 24h lower bound: 2026-12-17T02:30:45Z
  //   - 30d lower bound: 2026-11-18T02:30:45Z
  state.events = [
    // Site 1: 3 in last 24h, 5 in last 30d (plus 1 too old, 1 in future)
    { site_id: 1, timestamp: "2026-12-18T02:30:45.000Z" }, // exact upper bound (now) -> 24h & 30d
    { site_id: 1, timestamp: "2026-12-18T00:15:00.000Z" }, // 2h ago -> 24h & 30d
    { site_id: 1, timestamp: "2026-12-17T02:30:45.000Z" }, // exact 24h lower bound -> 24h & 30d
    { site_id: 1, timestamp: "2026-12-17T02:30:44.000Z" }, // 1s before 24h bound -> 30d only
    { site_id: 1, timestamp: "2026-11-18T02:30:45.000Z" }, // exact 30d lower bound -> 30d only
    { site_id: 1, timestamp: "2026-11-18T02:30:44.000Z" }, // 1s before 30d bound -> excluded
    { site_id: 1, timestamp: "2026-12-18T02:30:46.000Z" }, // 1s in future -> excluded
    // Site 2: 0 in last 24h, 2 in last 30d
    { site_id: 2, timestamp: "2026-12-10T12:00:00.000Z" },
    { site_id: 2, timestamp: "2026-12-01T08:00:00.000Z" },
    // Site 3: 0 events
  ];

  // Artificial cloud rollup rows (hourly_events_by_site_mv_target)
  state.hourlyRows = [
    { site_id: 1, event_hour: "2026-12-18T02:00:00.000Z", event_count: 10 }, // 24h & 30d
    { site_id: 1, event_hour: "2026-12-17T03:00:00.000Z", event_count: 5 }, // 24h & 30d
    { site_id: 1, event_hour: "2026-12-10T12:00:00.000Z", event_count: 20 }, // 30d only
    { site_id: 1, event_hour: "2026-11-01T00:00:00.000Z", event_count: 99 }, // >30d excluded
    { site_id: 2, event_hour: "2026-12-05T10:00:00.000Z", event_count: 7 }, // 30d only
  ];

  await (pgClient as any).exec(`
    TRUNCATE "funnels", "goals", "sites", "member", "user", "organization" RESTART IDENTITY;
    INSERT INTO "organization" ("id","name","slug","createdAt") VALUES
      ('org_free','Free Org','free-org','2026-01-01 00:00:00'),
      ('org_pro','Pro Org','pro-org','2026-02-01 00:00:00');
    INSERT INTO "user" ("id","name","email") VALUES
      ('u_free','Free Owner','free@example.com'),
      ('u_pro','Pro Owner','pro@example.com');
    INSERT INTO "member" ("id","organizationId","userId","role") VALUES
      ('m_free','org_free','u_free','owner'),
      ('m_pro','org_pro','u_pro','owner');
    INSERT INTO "sites" ("name","type","domain","organization_id","created_at","public","sessionReplay") VALUES
      ('Active Site','web','active.example.com','org_pro','2026-03-01 00:00:00',true,true),
      ('Older Traffic Site','mobile','older.example.com','org_free','2026-04-01 00:00:00',false,false),
      ('Quiet Site',NULL,'quiet.example.com',NULL,'2026-05-01 00:00:00',false,false);
    INSERT INTO "goals" ("site_id","name","goal_type","config") VALUES
      (1,'Signup','event','{}'),
      (1,'Pricing','path','{}'),
      (2,'Download','event','{}');
    INSERT INTO "funnels" ("site_id","user_id","data") VALUES
      (1,'u_pro','{}');
  `);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getAdminSites", () => {
  it("queries events directly in UTC on self-hosted installs when hourly_events_by_site_mv_target does not exist", async () => {
    state.isCloud = false;
    const reply = replyStub();

    await getAdminSites(requestStub(), reply);

    expect(reply.statusCode).toBe(200);
    expect(state.executedQueries).toHaveLength(1);
    expect(state.executedQueries[0]).not.toContain("hourly_events_by_site_mv_target");
    expect(state.executedQueries[0]).toMatch(/\bFROM\s+events\b/i);
    expect(state.executedQueries[0]).toContain("toDateTime('2026-12-17 02:30:45', 'UTC')");
    expect(state.executedQueries[0]).toContain("toDateTime('2026-11-18 02:30:45', 'UTC')");
    expect(state.executedQueries[0]).toContain("toDateTime('2026-12-18 02:30:45', 'UTC')");

    const body = reply.body as any[];
    expect(body.map(site => site.siteId)).toEqual([3, 2, 1]);

    const byId = Object.fromEntries(body.map(site => [site.siteId, site]));
    expect(byId[1]).toMatchObject({
      siteId: 1,
      name: "Active Site",
      type: "web",
      domain: "active.example.com",
      eventsLast24Hours: 3,
      eventsLast30Days: 5,
      goalsCount: 2,
      funnelsCount: 1,
      sessionReplay: true,
      organizationOwnerEmail: "pro@example.com",
      subscription: { planName: "pro1m", status: "active" },
    });
    expect(typeof byId[1].eventsLast24Hours).toBe("number");
    expect(typeof byId[1].eventsLast30Days).toBe("number");

    expect(byId[2]).toMatchObject({
      siteId: 2,
      type: "mobile",
      eventsLast24Hours: 0,
      eventsLast30Days: 2,
      goalsCount: 1,
      funnelsCount: 0,
      organizationOwnerEmail: "free@example.com",
      subscription: { planName: "free", status: "free" },
    });
    expect(typeof byId[2].eventsLast24Hours).toBe("number");

    expect(byId[3]).toMatchObject({
      siteId: 3,
      type: "web",
      eventsLast24Hours: 0,
      eventsLast30Days: 0,
      goalsCount: 0,
      funnelsCount: 0,
      organizationOwnerEmail: null,
      subscription: { planName: "free", status: "free" },
    });
  });

  it("keeps querying hourly_events_by_site_mv_target on cloud installs", async () => {
    state.isCloud = true;
    const reply = replyStub();

    await getAdminSites(requestStub(), reply);

    expect(reply.statusCode).toBe(200);
    expect(state.executedQueries).toHaveLength(2);
    expect(state.executedQueries.every(q => q.includes("hourly_events_by_site_mv_target"))).toBe(true);
    expect(state.executedQueries[0]).toContain("event_hour >= toDateTime('2026-12-17 02:30:45', 'UTC')");
    expect(state.executedQueries[0]).toContain("event_hour <= toDateTime('2026-12-18 02:30:45', 'UTC')");
    expect(state.executedQueries[1]).toContain("event_hour >= toDateTime('2026-11-18 02:30:45', 'UTC')");
    expect(state.executedQueries[1]).toContain("event_hour <= toDateTime('2026-12-18 02:30:45', 'UTC')");

    const byId = Object.fromEntries((reply.body as any[]).map(site => [site.siteId, site]));
    expect(byId[1]).toMatchObject({ eventsLast24Hours: 15, eventsLast30Days: 35 });
    expect(byId[2]).toMatchObject({ eventsLast24Hours: 0, eventsLast30Days: 7 });
    expect(byId[3]).toMatchObject({ eventsLast24Hours: 0, eventsLast30Days: 0 });
  });

  it("propagates unrelated ClickHouse errors without suppressing them", async () => {
    state.isCloud = false;
    state.clickhouseError = new Error("ClickHouseError: Connection refused");

    await expect(getAdminSites(requestStub(), replyStub())).rejects.toThrow("ClickHouseError: Connection refused");

    state.isCloud = true;
    await expect(getAdminSites(requestStub(), replyStub())).rejects.toThrow("ClickHouseError: Connection refused");
  });
});
