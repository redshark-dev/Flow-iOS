import { profileStorage } from "./storage/profileStorage";
import type { Rgb } from "./useDominantColor";

export type PlaylistCardColor = "artwork" | "soft" | "theme";
export const PLAYLIST_CARD_COLORS: readonly PlaylistCardColor[] = ["artwork", "soft", "theme"];

export function isPlaylistCardColor(value: string): value is PlaylistCardColor {
  return (PLAYLIST_CARD_COLORS as readonly string[]).includes(value);
}

/** Share of the cover tint blended into the stacked sheets and card surface. */
export function playlistSheetMix(mode: PlaylistCardColor): { near: number; far: number; card: number } {
  switch (mode) {
    case "soft":
      return { near: 26, far: 16, card: 12 };
    case "theme":
      return { near: 0, far: 0, card: 0 };
    default:
      return { near: 55, far: 35, card: 24 };
  }
}

/** Optional tinted card surface background for Artwork / Soft playlist card modes. */
export function playlistCardSurface(mode: PlaylistCardColor, tint: Rgb | null): string | undefined {
  const { card } = playlistSheetMix(mode);
  if (card <= 0) return undefined;
  if (!tint) return "var(--color-surface-container-low)";
  return `color-mix(in oklab, var(--color-surface-container-low), rgb(${tint.r} ${tint.g} ${tint.b}) ${card}%)`;
}

export type PlaylistViewMode = "grid" | "list";
export type PlaylistViewKind = "video" | "music";

const VIEW_KEY: Record<PlaylistViewKind, string> = {
  video: "flow_playlist_view_video_v1",
  music: "flow_playlist_view_music_v1",
};

export function loadPlaylistViewMode(kind: PlaylistViewKind): PlaylistViewMode {
  try {
    return profileStorage.getItem(VIEW_KEY[kind], "profile") === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

export function savePlaylistViewMode(kind: PlaylistViewKind, mode: PlaylistViewMode): void {
  try {
    profileStorage.setItem(VIEW_KEY[kind], mode, "profile");
  } catch {
    // Ignore storage errors.
  }
}
