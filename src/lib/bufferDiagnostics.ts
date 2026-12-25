import { recordDiagnostic } from "./diagnostics";

export interface BufferStallEntry {
  startedAt: string;
  positionSeconds: number;
  durationMs: number | null;
  source: "native" | "web";
  videoId: string | null;
}

const MAX_STALLS = 40;
const stalls: BufferStallEntry[] = [];

/** Formats a playback position in seconds as `m:ss` or `h:mm:ss`. */
export function formatPlaybackPosition(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

export function formatBufferStall(entry: BufferStallEntry): string {
  const pos = formatPlaybackPosition(entry.positionSeconds);
  const dur = entry.durationMs === null ? "ongoing" : `${(entry.durationMs / 1000).toFixed(1)}s`;
  const id = entry.videoId ? ` video=${entry.videoId}` : "";
  return `${entry.startedAt}  at ${pos} (${dur}, ${entry.source}${id})`;
}

export function getBufferStalls(): BufferStallEntry[] {
  return stalls.slice();
}

export function clearBufferStalls(): void {
  stalls.length = 0;
}

function pushStall(entry: BufferStallEntry): BufferStallEntry {
  stalls.push(entry);
  if (stalls.length > MAX_STALLS) {
    stalls.splice(0, stalls.length - MAX_STALLS);
  }
  return entry;
}

/** Tracks buffering start/end transitions for a player surface and logs each stall to diagnostics. */
export class BufferStallTracker {
  private active: { entry: BufferStallEntry; startedAtMs: number } | null = null;
  private readonly source: "native" | "web";
  private readonly now: () => number;

  constructor(source: "native" | "web", now: () => number = () => Date.now()) {
    this.source = source;
    this.now = now;
  }

  start(positionSeconds: number, videoId: string | null = null): boolean {
    if (this.active) return false;
    const startedAtMs = this.now();
    const pos = Number.isFinite(positionSeconds) && positionSeconds >= 0 ? positionSeconds : 0;
    const entry = pushStall({
      startedAt: new Date(startedAtMs).toISOString(),
      positionSeconds: pos,
      durationMs: null,
      source: this.source,
      videoId,
    });
    this.active = { entry, startedAtMs };
    const id = videoId ? ` video=${videoId}` : "";
    recordDiagnostic("player", `buffering started at ${formatPlaybackPosition(pos)} (${this.source}${id})`);
    return true;
  }

  end(positionSeconds?: number): number | null {
    if (!this.active) return null;
    const durationMs = Math.max(0, this.now() - this.active.startedAtMs);
    this.active.entry.durationMs = durationMs;
    const pos =
      positionSeconds !== undefined && Number.isFinite(positionSeconds) && positionSeconds >= 0
        ? positionSeconds
        : this.active.entry.positionSeconds;
    const id = this.active.entry.videoId ? ` video=${this.active.entry.videoId}` : "";
    this.active = null;
    recordDiagnostic(
      "player",
      `buffering ended at ${formatPlaybackPosition(pos)} after ${(durationMs / 1000).toFixed(1)}s (${this.source}${id})`,
    );
    return durationMs;
  }

  reset(): void {
    if (!this.active) return;
    this.active.entry.durationMs = Math.max(0, this.now() - this.active.startedAtMs);
    this.active = null;
  }
}
