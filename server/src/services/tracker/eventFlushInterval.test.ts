import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const insert = vi.hoisted(() => vi.fn());
// Keep a local .env from restoring the variable in the unset case.
vi.mock("dotenv", () => ({ default: { config: vi.fn() } }));
vi.mock("dotenv/config", () => ({}));
vi.mock("../../db/clickhouse/clickhouse.js", () => ({ clickhouse: { insert } }));
vi.mock("../../db/geolocation/geolocation.js", () => ({ getLocation: async () => ({}) }));
vi.mock("../../db/geolocation/asn.js", () => ({ lookupAsn: () => undefined }));
vi.mock("../userId/userIdService.js", () => ({ userIdService: {} }));

async function queueEvents(interval: string | undefined) {
  vi.stubEnv("EVENT_FLUSH_INTERVAL_MS", interval);
  const { pageviewQueue } = await import("./pageviewQueue.js");
  const { botEventQueue, botObservationQueue } = await import("./botBlocking/botEventQueue.js");
  const queues = [pageviewQueue, botEventQueue, botObservationQueue];
  const event = {
    site_id: 42,
    hostname: "example.com",
    pathname: "/",
    querystring: "",
    sessionId: "session",
    timestamp: new Date().toISOString(),
    ipAddress: "203.0.113.10",
    ua: { browser: {}, os: {}, device: {} },
  } as Parameters<typeof botEventQueue.add>[0];
  for (const queue of queues) await queue.add(event);
  return queues;
}

describe("event queue flush interval", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    insert.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([undefined, "", "0", "-1", "1000.5", "10s", "2147483648"])(
    "uses one second when EVENT_FLUSH_INTERVAL_MS is %s",
    async value => {
      await queueEvents(value);
      await vi.advanceTimersByTimeAsync(999);
      expect(insert).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(insert).toHaveBeenCalledTimes(3);
    }
  );

  it("batches pageviews, bot events and observations over the configured interval", async () => {
    await queueEvents("10000");
    await vi.advanceTimersByTimeAsync(1000);
    await queueEvents("10000");
    await vi.advanceTimersByTimeAsync(8999);
    expect(insert).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(insert.mock.calls.map(([batch]) => batch.table).sort()).toEqual([
      "bot_events",
      "bot_observations",
      "events",
    ]);
    for (const [batch] of insert.mock.calls) expect(batch.values).toHaveLength(2);
  });

  it("drains all queues on shutdown without waiting for the configured interval", async () => {
    const queues = await queueEvents("10000");
    await Promise.all(queues.map(queue => queue.drain()));
    expect(insert).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(10000);
    expect(insert).toHaveBeenCalledTimes(3);
  });
});
