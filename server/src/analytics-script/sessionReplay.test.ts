import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionReplayRecorder } from "./sessionReplay.js";
import type { ScriptConfig } from "./types.js";

const config: ScriptConfig = {
  namespace: "rybbit",
  analyticsHost: "https://analytics.example.com",
  siteId: "123",
  visitorId: "visitor-123",
  debounceDuration: 0,
  autoTrackPageview: true,
  autoTrackSpa: true,
  trackQuerystring: true,
  trackUrlFragments: false,
  trackOutbound: true,
  enableWebVitals: false,
  trackErrors: false,
  enableSessionReplay: true,
  sessionReplayBatchSize: 50,
  sessionReplayBatchInterval: 5000,
  sessionReplayMaskTextSelectors: [],
  skipPatterns: [],
  maskPatterns: [],
  trackButtonClicks: false,
  trackCopy: false,
  trackFormInteractions: false,
  tag: "",
  featureFlagsEnabled: false,
  featureFlags: {},
};

describe("SessionReplayRecorder identity", () => {
  let emit: (event: unknown) => void;
  let recorder: SessionReplayRecorder;
  let sendBatch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    window.rrweb = {
      record: vi.fn(options => {
        emit = options.emit;
        return vi.fn();
      }),
    };

    sendBatch = vi.fn().mockResolvedValue(undefined);
    recorder = new SessionReplayRecorder(config, "employee-alice", sendBatch);
    await recorder.initialize();
  });

  afterEach(() => {
    recorder.cleanup();
    delete window.rrweb;
  });

  it("flushes buffered events before changing the identified user", async () => {
    emit({ type: 2, data: { user: "employee-alice" }, timestamp: 1_700_000_000_000 });

    recorder.updateUserId("employee-bob");

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(1));
    expect(sendBatch.mock.calls[0][0]).toMatchObject({
      userId: "employee-alice",
      events: [{ data: { user: "employee-alice" } }],
    });

    emit({ type: 2, data: { user: "employee-bob" }, timestamp: 1_700_000_001_000 });
    recorder.stopRecording();

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(2));
    expect(sendBatch.mock.calls[1][0]).toMatchObject({
      userId: "employee-bob",
      events: [{ data: { user: "employee-bob" } }],
    });
  });
});

describe("SessionReplayRecorder size cap", () => {
  let emit: (event: unknown) => void;
  let stopRrweb: ReturnType<typeof vi.fn>;
  let recorder: SessionReplayRecorder;
  let sendBatch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    stopRrweb = vi.fn();
    window.rrweb = {
      record: vi.fn(options => {
        emit = options.emit;
        return stopRrweb;
      }),
    };

    sendBatch = vi.fn().mockResolvedValue({ success: true, stopRecording: true });
    recorder = new SessionReplayRecorder(config, "visitor", sendBatch);
    await recorder.initialize();
  });

  afterEach(() => {
    recorder.cleanup();
    delete window.rrweb;
  });

  it("stops recording for the page when the server reports the cap", async () => {
    emit({ type: 2, data: {}, timestamp: 1_700_000_000_000 });
    recorder.onPageChange();

    await vi.waitFor(() => expect(recorder.isActive()).toBe(false));
    expect(stopRrweb).toHaveBeenCalledOnce();

    // Neither a later restart nor cleanup sends anything more.
    recorder.startRecording();
    expect(recorder.isActive()).toBe(false);
    recorder.cleanup();
    expect(sendBatch).toHaveBeenCalledOnce();
  });
});

describe("SessionReplayRecorder retries", () => {
  let emit: (event: unknown) => void;
  let recorder: SessionReplayRecorder;
  let sendBatch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    window.rrweb = {
      record: vi.fn(options => {
        emit = options.emit;
        return vi.fn();
      }),
    };

    sendBatch = vi.fn().mockResolvedValue(undefined);
    recorder = new SessionReplayRecorder(config, "employee-alice", sendBatch);
    await recorder.initialize();
  });

  afterEach(() => {
    recorder.cleanup();
    delete window.rrweb;
  });

  it("retries a failed batch under the identity it was recorded with", async () => {
    sendBatch.mockRejectedValueOnce(new Error("503"));
    emit({ type: 2, data: { user: "employee-alice" }, timestamp: 1_700_000_000_000 });

    recorder.updateUserId("employee-bob");
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(1));

    emit({ type: 3, data: { user: "employee-bob" }, timestamp: 1_700_000_001_000 });
    recorder.onPageChange();

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));
    const retried = sendBatch.mock.calls.slice(1).map(([batch]) => batch);
    expect(retried).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: "employee-alice", events: [expect.objectContaining({ type: 2 })] }),
        expect.objectContaining({ userId: "employee-bob", events: [expect.objectContaining({ type: 3 })] }),
      ])
    );
  });

  it("merges repeated failures from one identity and page into a single retry", async () => {
    sendBatch
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));

    emit({ type: 2, data: {}, timestamp: 1_700_000_000_000 });
    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(1));
    emit({ type: 3, data: {}, timestamp: 1_700_000_001_000 });
    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));

    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(4));
    expect(sendBatch.mock.calls[3][0].events.map((event: { type: number }) => event.type)).toEqual([2, 3]);
  });
});

describe("SessionReplayRecorder page hide", () => {
  let emit: (event: unknown) => void;
  let stopRrweb: ReturnType<typeof vi.fn>;
  let recorder: SessionReplayRecorder;
  let sendBatch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    stopRrweb = vi.fn();
    window.rrweb = {
      record: vi.fn(options => {
        emit = options.emit;
        return stopRrweb;
      }),
    };

    sendBatch = vi.fn().mockResolvedValue(undefined);
    recorder = new SessionReplayRecorder(config, "visitor", sendBatch);
    await recorder.initialize();
  });

  afterEach(() => {
    recorder.cleanup();
    delete window.rrweb;
  });

  it("flushes the buffer on pagehide and keeps recording", async () => {
    emit({ type: 3, data: {}, timestamp: 1_700_000_000_000 });

    window.dispatchEvent(new Event("pagehide"));

    expect(sendBatch).toHaveBeenCalledOnce();
    // A page restored from the back/forward cache carries on recording.
    expect(recorder.isActive()).toBe(true);
    expect(stopRrweb).not.toHaveBeenCalled();
  });

  it("flushes when the page becomes hidden", async () => {
    emit({ type: 3, data: {}, timestamp: 1_700_000_000_000 });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

    document.dispatchEvent(new Event("visibilitychange"));
    visibility.mockRestore();

    expect(sendBatch).toHaveBeenCalledWith(expect.objectContaining({ events: [expect.anything()] }));
  });
});

describe("SessionReplayRecorder full snapshot requests", () => {
  let emit: (event: unknown) => void;
  let takeFullSnapshot: ReturnType<typeof vi.fn>;
  let recorder: SessionReplayRecorder;
  let sendBatch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    takeFullSnapshot = vi.fn(() => {
      emit({ type: 4, data: {}, timestamp: 1_700_000_002_000 });
      emit({ type: 2, data: {}, timestamp: 1_700_000_002_000 });
    });
    window.rrweb = {
      record: Object.assign(
        vi.fn(options => {
          emit = options.emit;
          return vi.fn();
        }),
        { takeFullSnapshot }
      ),
    };

    sendBatch = vi.fn().mockResolvedValue(undefined);
    recorder = new SessionReplayRecorder(config, "visitor", sendBatch);
    await recorder.initialize();
  });

  afterEach(() => {
    recorder.cleanup();
    delete window.rrweb;
  });

  const typesSent = () =>
    sendBatch.mock.calls.map(([batch]) => batch.events.map((event: { type: number }) => event.type));

  it("sends what came before, then a batch that opens with the snapshot", async () => {
    sendBatch.mockResolvedValueOnce({ success: true, takeFullSnapshot: true });
    emit({ type: 3, data: {}, timestamp: 1_700_000_000_000 });
    recorder.onPageChange();
    emit({ type: 3, data: {}, timestamp: 1_700_000_001_000 });

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));
    expect(takeFullSnapshot).toHaveBeenCalledWith(true);
    expect(typesSent()).toEqual([[3], [3], [4, 2]]);
  });

  it("takes one snapshot for several batches that ask at once", async () => {
    sendBatch.mockResolvedValue({ success: true, takeFullSnapshot: true });
    emit({ type: 3, data: {}, timestamp: 1_700_000_000_000 });
    recorder.onPageChange();
    emit({ type: 3, data: {}, timestamp: 1_700_000_001_000 });
    recorder.onPageChange();

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));
    expect(takeFullSnapshot).toHaveBeenCalledOnce();
  });

  it("runs a request that arrives inside the cooldown once the cooldown ends", async () => {
    vi.useFakeTimers();
    try {
      // A rollover asks for a snapshot; five seconds later identify() moves the
      // visitor again and the server asks once more.
      sendBatch.mockResolvedValueOnce({ success: true, takeFullSnapshot: true });
      emit({ type: 3, data: {}, timestamp: 1_700_000_000_000 });
      recorder.onPageChange();
      await vi.advanceTimersByTimeAsync(0);
      expect(takeFullSnapshot).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(5_000);
      sendBatch.mockResolvedValueOnce({ success: true, takeFullSnapshot: true });
      emit({ type: 3, data: {}, timestamp: 1_700_000_005_000 });
      recorder.onPageChange();
      await vi.advanceTimersByTimeAsync(0);
      expect(takeFullSnapshot).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(5_000);
      expect(takeFullSnapshot).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores the request once recording has stopped", async () => {
    sendBatch.mockResolvedValueOnce({ success: true, takeFullSnapshot: true });
    emit({ type: 3, data: {}, timestamp: 1_700_000_000_000 });
    recorder.stopRecording();

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledOnce());
    expect(takeFullSnapshot).not.toHaveBeenCalled();
  });
});

describe("SessionReplayRecorder oversized batches", () => {
  type Batch = { userId: string; events: { type: number; data: { size: number } }[] };

  let emit: (event: unknown) => void;
  let takeFullSnapshot: ReturnType<typeof vi.fn>;
  let recorder: SessionReplayRecorder;
  let sendBatch: ReturnType<typeof vi.fn>;
  let stored: number[][];

  // A server that takes at most 10 units of event data per batch.
  const receive = (batch: Batch) => {
    if (batch.events.reduce((total, event) => total + event.data.size, 0) > 10) {
      return { tooLarge: true };
    }
    stored.push(batch.events.map(event => event.data.size));
    return { success: true };
  };

  const record = (sizes: number[]) =>
    sizes.forEach((size, index) => emit({ type: 3, data: { size }, timestamp: 1_700_000_000_000 + index }));

  beforeEach(async () => {
    stored = [];
    takeFullSnapshot = vi.fn();
    window.rrweb = {
      record: Object.assign(
        vi.fn(options => {
          emit = options.emit;
          return vi.fn();
        }),
        { takeFullSnapshot }
      ),
    };

    sendBatch = vi.fn(async (batch: Batch) => receive(batch));
    recorder = new SessionReplayRecorder(config, "employee-alice", sendBatch);
    await recorder.initialize();
  });

  afterEach(() => {
    recorder.cleanup();
    delete window.rrweb;
  });

  const tooLargeOnce = () => sendBatch.mockImplementationOnce(async () => ({ tooLarge: true }));

  it("splits a refused batch until every part fits, in order", async () => {
    record([6, 1, 6, 2, 9]);
    recorder.onPageChange();

    await vi.waitFor(() => expect(stored.flat()).toEqual([6, 1, 6, 2, 9]));
    expect(sendBatch.mock.calls.every(([batch]) => batch.userId === "employee-alice" && batch.metadata)).toBe(true);
  });

  it("drops only the event that can't fit on its own", async () => {
    record([1, 11, 2]);
    recorder.onPageChange();

    await vi.waitFor(() => expect(stored.flat()).toEqual([1, 2]));
    const sent = sendBatch.mock.calls.length;

    // Nothing is left over to retry.
    recorder.onPageChange();
    expect(sendBatch).toHaveBeenCalledTimes(sent);
  });

  it("isolates one huge event without halving down to it", async () => {
    for (let i = 0; i < 40; i++) {
      emit({ type: 3, data: { size: i === 5 ? 11 : 0, text: i === 5 ? "x".repeat(10_000) : "" }, timestamp: i });
    }
    recorder.onPageChange();

    await vi.waitFor(() => expect(stored.flat()).toHaveLength(39));
    // The whole batch, one part that still holds the event, and the event.
    const refused = sendBatch.mock.calls.filter(([batch]) =>
      batch.events.some((event: { data: { size: number } }) => event.data.size === 11)
    );
    expect(refused).toHaveLength(3);
  });

  it("keeps events of one millisecond, and a snapshot with its Meta event, in one part", async () => {
    tooLargeOnce();
    tooLargeOnce();
    emit({ type: 3, data: { size: 1 }, timestamp: 1 });
    emit({ type: 4, data: { size: 2 }, timestamp: 2 });
    emit({ type: 2, data: { size: 3 }, timestamp: 3 });
    emit({ type: 3, data: { size: 4, text: "x".repeat(100) }, timestamp: 3 });
    recorder.onPageChange();

    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));
    expect(stored).toEqual([[2, 3, 4]]);
  });

  it("retries what is left, in order, when a part fails", async () => {
    tooLargeOnce();
    sendBatch.mockRejectedValueOnce(new Error("503"));
    record([6, 4]);
    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(2));
    // The second part must not overtake the first.
    await Promise.resolve();
    expect(stored).toEqual([]);

    recorder.onPageChange();
    await vi.waitFor(() => expect(stored).toEqual([[6, 4]]));
  });

  it("doesn't retry the part that was stored", async () => {
    tooLargeOnce();
    sendBatch.mockImplementationOnce(async (batch: Batch) => receive(batch));
    sendBatch.mockRejectedValueOnce(new Error("503"));
    record([6, 7]);
    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));
    await Promise.resolve();

    recorder.onPageChange();
    await vi.waitFor(() => expect(stored).toEqual([[6], [7]]));
  });

  it("stops at the size cap without sending the other part", async () => {
    tooLargeOnce();
    sendBatch.mockImplementationOnce(async () => ({ success: true, stopRecording: true }));
    record([6, 7]);
    recorder.onPageChange();

    await vi.waitFor(() => expect(recorder.isActive()).toBe(false));
    expect(sendBatch).toHaveBeenCalledTimes(2);
  });

  it("doesn't take another snapshot when a later part has one", async () => {
    sendBatch.mockImplementation(async (batch: Batch) => {
      const result = receive(batch);
      return result.tooLarge || batch.events.some(event => event.type === 2)
        ? result
        : { success: true, takeFullSnapshot: true };
    });
    record([6, 5]);
    emit({ type: 2, data: { size: 10 }, timestamp: 1_700_000_000_002 });
    recorder.onPageChange();

    await vi.waitFor(() => expect(stored).toEqual([[6], [5], [10]]));
    expect(takeFullSnapshot).not.toHaveBeenCalled();
  });

  it("takes a requested snapshot after the last part, once", async () => {
    let storedBeforeSnapshot: number[][] = [];
    takeFullSnapshot.mockImplementation(() => {
      storedBeforeSnapshot = [...stored];
    });
    sendBatch.mockImplementation(async (batch: Batch) => {
      const result = receive(batch);
      return result.tooLarge ? result : { success: true, takeFullSnapshot: true };
    });
    record([6, 5]);
    recorder.onPageChange();

    await vi.waitFor(() => expect(takeFullSnapshot).toHaveBeenCalledOnce());
    expect(storedBeforeSnapshot).toEqual([[6], [5]]);
  });

  it("takes a requested snapshot after the retry when a later part fails", async () => {
    tooLargeOnce();
    sendBatch.mockImplementationOnce(async (batch: Batch) => ({ ...receive(batch), takeFullSnapshot: true }));
    sendBatch.mockRejectedValueOnce(new Error("503"));
    record([6, 5]);
    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    expect(takeFullSnapshot).not.toHaveBeenCalled();

    // The retry fails too, after a new batch that it is then joined to.
    let failRetry = () => {};
    sendBatch.mockImplementationOnce(() => new Promise((_, reject) => (failRetry = () => reject(new Error("503")))));
    sendBatch.mockRejectedValueOnce(new Error("503"));
    record([1]);
    recorder.onPageChange();
    await vi.waitFor(() => expect(sendBatch).toHaveBeenCalledTimes(5));
    await Promise.resolve();
    failRetry();
    await Promise.resolve();
    expect(takeFullSnapshot).not.toHaveBeenCalled();
    recorder.onPageChange();

    await vi.waitFor(() => expect(takeFullSnapshot).toHaveBeenCalledOnce());
    expect(stored).toEqual([[6], [1, 5]]);
    expect(sendBatch.mock.calls.every(([batch]) => !("needsFullSnapshot" in batch))).toBe(true);
  });

  it("takes a requested snapshot when the server drops the part that has one", async () => {
    tooLargeOnce();
    sendBatch.mockImplementationOnce(async (batch: Batch) => ({ ...receive(batch), takeFullSnapshot: true }));
    sendBatch.mockResolvedValueOnce(undefined);
    record([6]);
    emit({ type: 2, data: { size: 5 }, timestamp: 1_700_000_000_002 });
    recorder.onPageChange();

    await vi.waitFor(() => expect(takeFullSnapshot).toHaveBeenCalledOnce());
    expect(stored).toEqual([[6]]);
  });
});
