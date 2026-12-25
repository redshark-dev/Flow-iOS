import { beforeEach, describe, expect, it } from "vitest";
import {
  isPlaylistCardColor,
  loadPlaylistViewMode,
  playlistCardSurface,
  playlistSheetMix,
  savePlaylistViewMode,
} from "./playlistCardLook";

describe("playlistCardLook", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("validates card colour modes and scales sheet/card tint strength", () => {
    expect(isPlaylistCardColor("artwork")).toBe(true);
    expect(isPlaylistCardColor("soft")).toBe(true);
    expect(isPlaylistCardColor("theme")).toBe(true);
    expect(isPlaylistCardColor("unknown")).toBe(false);

    const art = playlistSheetMix("artwork");
    const soft = playlistSheetMix("soft");
    const theme = playlistSheetMix("theme");
    expect(art.near).toBeGreaterThan(soft.near);
    expect(soft.near).toBeGreaterThan(theme.near);
    expect(theme).toEqual({ near: 0, far: 0, card: 0 });
  });

  it("computes tinted card surface only for artwork and soft modes", () => {
    const tint = { r: 210, g: 90, b: 60 };
    expect(playlistCardSurface("artwork", tint)).toContain("24%");
    expect(playlistCardSurface("soft", tint)).toContain("12%");
    expect(playlistCardSurface("theme", tint)).toBeUndefined();
  });

  it("remembers list vs grid view independently for video and music playlists", () => {
    expect(loadPlaylistViewMode("video")).toBe("grid");
    expect(loadPlaylistViewMode("music")).toBe("grid");

    savePlaylistViewMode("video", "list");
    expect(loadPlaylistViewMode("video")).toBe("list");
    expect(loadPlaylistViewMode("music")).toBe("grid");

    savePlaylistViewMode("music", "list");
    savePlaylistViewMode("video", "grid");
    expect(loadPlaylistViewMode("video")).toBe("grid");
    expect(loadPlaylistViewMode("music")).toBe("list");
  });
});
