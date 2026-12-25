import { describe, expect, it } from "vitest";
import type { StreamInfo, StreamVariant } from "../types/video";
import { summarizeQualitySizes } from "./videoQualitySizes";

function makeVariant(overrides: Partial<StreamVariant>): StreamVariant {
  return {
    id: "v1",
    qualityLabel: "1080p",
    mimeType: 'video/mp4; codecs="avc1.640028"',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrate: 2_500_000,
    contentLength: 30_000_000,
    approxDurationMs: 120_000,
    isPlayable: true,
    isVideoOnly: true,
    localUrl: "http://localhost/v1",
    ...overrides,
  } as StreamVariant;
}

function makeInfo(overrides: Partial<StreamInfo> = {}): StreamInfo {
  return {
    videoId: "abc123",
    title: "Sample",
    isLive: false,
    variants: [],
    audioTracks: [
      {
        id: "a1",
        label: "English",
        languageCode: "en",
        mimeType: 'audio/mp4; codecs="mp4a.40.2"',
        bitrate: 128_000,
        contentLength: 2_000_000,
        approxDurationMs: 120_000,
        isDefault: true,
        url: "https://example.com/a1",
        localUrl: "http://localhost/a1",
      },
    ],
    ...overrides,
  } as StreamInfo;
}

describe("summarizeQualitySizes", () => {
  it("groups variants by height, adds audio size for video-only tracks, and sorts descending", () => {
    const rows = summarizeQualitySizes(
      makeInfo({
        variants: [
          makeVariant({ id: "360", qualityLabel: "360p", width: 640, height: 360, contentLength: 6_000_000 }),
          makeVariant({ id: "1080-vp9", qualityLabel: "1080p", mimeType: 'video/webm; codecs="vp9"', contentLength: 22_000_000 }),
          makeVariant({ id: "1080-h264", qualityLabel: "1080p60", fps: 60, contentLength: 38_000_000 }),
          makeVariant({ id: "720-muxed", qualityLabel: "720p", width: 1280, height: 720, isVideoOnly: false, contentLength: 18_000_000 }),
        ],
      }),
    );

    expect(rows.map((r) => r.label)).toEqual(["1080p60", "720p", "360p"]);
    expect(rows.map((r) => r.bytes)).toEqual([40_000_000, 18_000_000, 8_000_000]);
  });

  it("returns empty for live streams", () => {
    expect(summarizeQualitySizes(makeInfo({ isLive: true, variants: [makeVariant({})] }))).toEqual([]);
  });
});
