import { beforeEach, describe, expect, it } from "vitest";
import { clearDiagnosticEvents, getDiagnosticEvents } from "./diagnostics";
import {
  BufferStallTracker,
  clearBufferStalls,
  formatBufferStall,
  formatPlaybackPosition,
  getBufferStalls,
} from "./bufferDiagnostics";

describe("bufferDiagnostics", () => {
  beforeEach(() => {
    clearDiagnosticEvents();
    clearBufferStalls();
  });

  it("formats playback positions cleanly", () => {
    expect(formatPlaybackPosition(0)).toBe("0:00");
    expect(formatPlaybackPosition(84.9)).toBe("1:24");
    expect(formatPlaybackPosition(3735)).toBe("1:02:15");
    expect(formatPlaybackPosition(-5)).toBe("0:00");
  });

  it("records stall start and end with duration in diagnostics and stall log", () => {
    let clock = 1_700_000_000_000;
    const tracker = new BufferStallTracker("native", () => clock);

    expect(tracker.start(84, "abc123")).toBe(true);
    // Repeated start while already stalled is ignored.
    expect(tracker.start(84, "abc123")).toBe(false);
    expect(getBufferStalls()).toHaveLength(1);
    const first = getBufferStalls()[0]!;
    expect(first.durationMs).toBeNull();
    expect(formatBufferStall(first)).toContain("at 1:24 (ongoing, native video=abc123)");

    clock += 2400;
    expect(tracker.end(84)).toBe(2400);
    const completed = getBufferStalls()[0]!;
    expect(completed.durationMs).toBe(2400);
    expect(formatBufferStall(completed)).toContain("at 1:24 (2.4s, native video=abc123)");

    const events = getDiagnosticEvents().map((e) => e.message);
    expect(events).toEqual([
      "buffering started at 1:24 (native video=abc123)",
      "buffering ended at 1:24 after 2.4s (native video=abc123)",
    ]);
  });

  it("closes out an ongoing stall silently on reset", () => {
    let clock = 1_700_000_000_000;
    const tracker = new BufferStallTracker("web", () => clock);
    tracker.start(12, "xyz789");
    clock += 1500;
    tracker.reset();
    expect(getBufferStalls()[0]?.durationMs).toBe(1500);
    expect(tracker.end()).toBeNull();
  });
});
