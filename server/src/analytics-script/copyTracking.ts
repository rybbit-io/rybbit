import { CopyProperties } from "./types.js";
import { Tracker } from "./tracking.js";
import { truncateText } from "./utils.js";

export class CopyTrackingManager {
  private tracker: Tracker;
  private boundHandleCopy: () => void;

  constructor(tracker: Tracker) {
    this.tracker = tracker;
    this.boundHandleCopy = this.handleCopy.bind(this);
  }

  initialize(): void {
    document.addEventListener("copy", this.boundHandleCopy);
  }

  private handleCopy(): void {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const text = selection.toString();
    const textLength = text.length;

    if (textLength === 0) return;

    // Get the source element of the selection
    const anchorNode = selection.anchorNode;
    const sourceElement = anchorNode instanceof HTMLElement
      ? anchorNode
      : anchorNode?.parentElement;

    if (!sourceElement) return;

    const properties: CopyProperties = {
      text: truncateText(text, 500),
      ...(textLength > 500 && { textLength }),
      sourceElement: sourceElement.tagName.toLowerCase(),
    };

    this.tracker.trackCopy(properties);
  }

  cleanup(): void {
    document.removeEventListener("copy", this.boundHandleCopy);
  }
}
