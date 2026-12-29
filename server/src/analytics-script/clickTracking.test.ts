import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClickTrackingManager } from "./clickTracking.js";
import type { Tracker } from "./tracking.js";
import type { ScriptConfig } from "./types.js";

describe("ClickTrackingManager", () => {
  let manager: ClickTrackingManager;
  let tracker: { trackButtonClick: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    tracker = { trackButtonClick: vi.fn() };
    manager = new ClickTrackingManager(
      tracker as unknown as Tracker,
      { trackButtonClicks: true } as ScriptConfig
    );
    manager.initialize();
  });

  afterEach(() => {
    manager.cleanup();
    document.body.innerHTML = "";
  });

  it("removes the document click listener on cleanup", () => {
    document.body.innerHTML = `<button>Submit</button>`;
    const button = document.querySelector("button")!;

    button.click();
    expect(tracker.trackButtonClick).toHaveBeenCalledTimes(1);

    manager.cleanup();

    // Re-create button to bypass per-element throttle and verify listener removal
    document.body.innerHTML = `<button>Submit Again</button>`;
    document.querySelector("button")!.click();
    expect(tracker.trackButtonClick).toHaveBeenCalledTimes(1);
  });

  it("ignores click events whose target is not an Element", () => {
    const event = new MouseEvent("click", { bubbles: true });
    expect(() => document.dispatchEvent(event)).not.toThrow();
    expect(tracker.trackButtonClick).not.toHaveBeenCalled();
  });
});
