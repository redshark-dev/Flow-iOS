import type { AudioTrack, StreamInfo, StreamVariant } from "../types/video";
import { formatBytes } from "./downloadOptions";
import { estimatedBytes } from "./nativeQualityMenu";
import { variantHeight } from "./qualityTier";

export interface QualitySizeRow {
  height: number;
  label: string;
  bytes: number;
  formatted: string;
}

function audioTrackBytes(track: AudioTrack | undefined): number {
  if (!track) return 0;
  if (track.contentLength && track.contentLength > 0) return track.contentLength;
  const bitrate = track.bitrate ?? 0;
  const durationSec = (track.approxDurationMs ?? 0) / 1000;
  return bitrate > 0 && durationSec > 0 ? Math.round((bitrate / 8) * durationSec) : 0;
}

function bestAudioBytes(tracks: readonly AudioTrack[] | undefined): number {
  if (!tracks || tracks.length === 0) return 0;
  const picked =
    tracks.find((track) => track.isDefault) ??
    [...tracks].sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
  return audioTrackBytes(picked);
}

const isH264 = (variant: StreamVariant) => /avc1/i.test(variant.mimeType ?? "");
const isHdr = (variant: StreamVariant) => /HDR/i.test(variant.qualityLabel);

/**
 * Estimates total data usage (video + audio) per distinct resolution for Video Details.
 * Prefers standard SDR H.264 streams (then highest bitrate) so each height appears once.
 */
export function summarizeQualitySizes(info: StreamInfo): QualitySizeRow[] {
  if (info.isLive || !info.variants?.length) return [];
  const audioBytes = bestAudioBytes(info.audioTracks);
  const byHeight = new Map<number, StreamVariant[]>();

  for (const variant of info.variants) {
    if (!variant.isPlayable) continue;
    const height = variantHeight(variant);
    if (!height || height <= 0) continue;
    byHeight.set(height, [...(byHeight.get(height) ?? []), variant]);
  }

  const rows: QualitySizeRow[] = [];
  for (const [height, group] of [...byHeight.entries()].sort((a, b) => b[0] - a[0])) {
    const sorted = [...group].sort(
      (a, b) =>
        Number(isHdr(a)) - Number(isHdr(b)) ||
        Number(isH264(b)) - Number(isH264(a)) ||
        (b.fps ?? 0) - (a.fps ?? 0) ||
        (b.bitrate ?? 0) - (a.bitrate ?? 0),
    );
    const picked = sorted.find((v) => estimatedBytes(v, v.isVideoOnly ? audioBytes : 0) !== null);
    if (!picked) continue;
    const bytes = estimatedBytes(picked, picked.isVideoOnly ? audioBytes : 0);
    const formatted = bytes ? formatBytes(bytes) : null;
    if (!bytes || !formatted) continue;
    const fps = picked.fps && picked.fps > 30 ? String(picked.fps) : "";
    rows.push({ height, label: `${height}p${fps}`, bytes, formatted });
  }
  return rows;
}
