import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.fn();
const update = vi.fn();

vi.mock("../../db/postgres/postgres.js", () => ({
  db: {
    query: { sites: { findFirst: () => findFirst() } },
    update: () => ({
      set: (values: { icon: Buffer | null }) => ({
        where: () => ({ returning: () => update(values) }),
      }),
    }),
  },
}));

const { getSiteIcon, uploadSiteIcon } = await import("./siteIcon.js");

const ICON = Buffer.from("fake-png-bytes");

function replyStub() {
  const headers: Record<string, string> = {};
  const reply: any = {
    statusCode: 200,
    body: undefined as unknown,
    header(name: string, value: string) {
      headers[name] = value;
      return reply;
    },
    status(code: number) {
      reply.statusCode = code;
      return reply;
    },
    send(payload: unknown) {
      reply.body = payload;
      return reply;
    },
    headers,
  };
  return reply;
}

function request(ifNoneMatch?: string) {
  return {
    params: { siteId: "42" },
    headers: ifNoneMatch ? { "if-none-match": ifNoneMatch } : {},
  } as any;
}

describe("getSiteIcon", () => {
  beforeEach(() => {
    findFirst.mockReset();
  });

  it("serves the icon with a revalidating ETag", async () => {
    findFirst.mockResolvedValue({ icon: ICON });
    const reply = replyStub();

    await getSiteIcon(request(), reply);

    expect(reply.statusCode).toBe(200);
    expect(reply.body).toEqual(ICON);
    expect(reply.headers["ETag"]).toMatch(/^"[a-f0-9]{40}"$/);
    expect(reply.headers["Cache-Control"]).toContain("must-revalidate");
  });

  it("returns 304 when the client already has that icon", async () => {
    findFirst.mockResolvedValue({ icon: ICON });
    const first = replyStub();
    await getSiteIcon(request(), first);

    findFirst.mockResolvedValue({ icon: ICON });
    const second = replyStub();
    await getSiteIcon(request(first.headers["ETag"]), second);

    expect(second.statusCode).toBe(304);
  });

  it("serves a re-uploaded icon instead of a 304", async () => {
    findFirst.mockResolvedValue({ icon: ICON });
    const before = replyStub();
    await getSiteIcon(request(), before);

    // Same URL, different bytes — the stale ETag must no longer match.
    findFirst.mockResolvedValue({ icon: Buffer.from("different-png-bytes") });
    const after = replyStub();
    await getSiteIcon(request(before.headers["ETag"]), after);

    expect(after.statusCode).toBe(200);
    expect(after.headers["ETag"]).not.toBe(before.headers["ETag"]);
  });

  it("404s when the site has no icon", async () => {
    findFirst.mockResolvedValue({ icon: null });
    const reply = replyStub();

    await getSiteIcon(request(), reply);

    expect(reply.statusCode).toBe(404);
  });
});

describe("uploadSiteIcon", () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from("rest-of-the-image")]);
  const upload = (body: unknown) => ({ params: { siteId: "42" }, body }) as any;

  beforeEach(() => {
    update.mockReset();
    update.mockResolvedValue([{ siteId: 42 }]);
  });

  it("stores a base64 PNG", async () => {
    const reply = replyStub();

    await uploadSiteIcon(upload({ icon: PNG.toString("base64") }), reply);

    expect(reply.statusCode).toBe(200);
    expect(update).toHaveBeenCalledWith({ icon: PNG });
  });

  it("rejects a value that is not a string before decoding it", async () => {
    const from = vi.spyOn(Buffer, "from");
    const reply = replyStub();

    // An array-like would make Buffer.from() allocate its whole `length`.
    await uploadSiteIcon(upload({ icon: { length: 1_000_000_000 } }), reply);

    expect(reply.statusCode).toBe(400);
    expect(from).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    from.mockRestore();
  });

  it("rejects a string too long to fit the size limit before decoding it", async () => {
    const from = vi.spyOn(Buffer, "from");
    const reply = replyStub();

    await uploadSiteIcon(upload({ icon: "A".repeat(70_000) }), reply);

    expect(reply.statusCode).toBe(400);
    expect(from).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    from.mockRestore();
  });

  it("rejects data that is not a PNG", async () => {
    const reply = replyStub();

    await uploadSiteIcon(upload({ icon: Buffer.from("not-a-png").toString("base64") }), reply);

    expect(reply.statusCode).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
