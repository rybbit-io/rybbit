import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyTrackingManager } from "./copyTracking.js";
import type { Tracker } from "./tracking.js";

describe("CopyTrackingManager", () => {
  let manager: CopyTrackingManager;
  let tracker: { trackCopy: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    tracker = { trackCopy: vi.fn() };
    manager = new CopyTrackingManager(tracker as unknown as Tracker);
    manager.initialize();
  });

  afterEach(() => {
    manager.cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("removes the document copy listener on cleanup", () => {
    document.body.innerHTML = `<p>Hello world</p>`;
    const p = document.querySelector("p")!;
    vi.spyOn(window, "getSelection").mockReturnValue({
      isCollapsed: false,
      toString: () => "Hello world",
      anchorNode: p,
    } as unknown as Selection);

    document.dispatchEvent(new Event("copy"));
    expect(tracker.trackCopy).toHaveBeenCalledTimes(1);

    manager.cleanup();

    document.dispatchEvent(new Event("copy"));
    expect(tracker.trackCopy).toHaveBeenCalledTimes(1);
  });
});
