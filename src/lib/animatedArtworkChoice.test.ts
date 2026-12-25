import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAnimatedArtworkChoices,
  getAnimatedArtworkChoice,
  setAnimatedArtworkChoice,
} from "./animatedArtworkChoice";

describe("animatedArtworkChoice", () => {
  beforeEach(() => {
    clearAnimatedArtworkChoices();
  });

  it("defaults to auto for unknown songs", () => {
    expect(getAnimatedArtworkChoice("song-1")).toEqual({ mode: "auto" });
  });

  it("persists per-song mode and custom loop choices, and removes entry when reset to auto", () => {
    setAnimatedArtworkChoice("song-1", { mode: "still" }, 1000);
    expect(getAnimatedArtworkChoice("song-1")).toEqual({ mode: "still" });

    setAnimatedArtworkChoice("song-2", { mode: "music_video" }, 2000);
    expect(getAnimatedArtworkChoice("song-2")).toEqual({ mode: "music_video" });

    setAnimatedArtworkChoice(
      "song-3",
      { mode: "custom", url: "https://example.com/loop.m3u8", label: "Deluxe Edition" },
      3000,
    );
    expect(getAnimatedArtworkChoice("song-3")).toEqual({
      mode: "custom",
      url: "https://example.com/loop.m3u8",
      label: "Deluxe Edition",
    });

    setAnimatedArtworkChoice("song-1", { mode: "auto" }, 4000);
    expect(getAnimatedArtworkChoice("song-1")).toEqual({ mode: "auto" });
    expect(getAnimatedArtworkChoice("song-2")).toEqual({ mode: "music_video" });
  });
});
