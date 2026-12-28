import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getOrganizationSitesForCaller: vi.fn(),
}));

vi.mock("../../db/postgres/postgres.js", () => {
  // Resolves like a query and also answers the calls chained onto it.
  const rows = (): any =>
    Object.assign(Promise.resolve([]), { limit: rows, where: rows, innerJoin: rows, from: rows });
  return { db: { select: rows } };
});

vi.mock("../../db/clickhouse/clickhouse.js", () => ({
  clickhouse: { query: vi.fn(async () => ({})) },
}));

vi.mock("../analytics/utils/utils.js", () => ({
  processResults: vi.fn(async () => []),
}));

vi.mock("../../lib/auth-utils.js", () => ({
  getOrganizationSitesForCaller: mocks.getOrganizationSitesForCaller,
}));

vi.mock("../../lib/subscriptionUtils.js", () => ({
  siteRequiresPlan: () => false,
}));

vi.mock("../stripe/getSubscription.js", () => ({
  getSubscriptionInner: vi.fn(async () => null),
}));

vi.mock("../../lib/const.js", async importOriginal => ({
  ...(await importOriginal<typeof import("../../lib/const.js")>()),
  IS_CLOUD: false,
}));

import { getSitesFromOrg } from "./getSitesFromOrg.js";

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

describe("getSitesFromOrg", () => {
  beforeEach(() => {
    mocks.getOrganizationSitesForCaller.mockReset();
  });

  it("lists a site without its secrets or its icon bytes", async () => {
    mocks.getOrganizationSitesForCaller.mockResolvedValue([
      {
        siteId: 7,
        id: "abc123",
        name: "Example App",
        domain: "com.example.app",
        type: "mobile",
        organizationId: "org_1",
        createdAt: "2026-01-01T00:00:00.000Z",
        apiKey: "rb_secret",
        privateLinkKey: "private",
        icon: Buffer.alloc(32 * 1024, 1),
        accessRole: "admin",
      },
    ]);
    const reply = replyStub();

    await getSitesFromOrg(
      { params: { organizationId: "org_1" }, accessRole: "admin", log: { error: vi.fn() } } as any,
      reply
    );

    expect(reply.statusCode).toBe(200);
    const [site] = reply.body.sites;
    expect(site).toMatchObject({ siteId: 7, name: "Example App", type: "mobile", role: "admin" });
    expect(site).not.toHaveProperty("icon");
    expect(site).not.toHaveProperty("apiKey");
    expect(site).not.toHaveProperty("privateLinkKey");
    expect(JSON.stringify(reply.body).length).toBeLessThan(2000);
  });
});
