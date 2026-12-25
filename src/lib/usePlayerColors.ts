import { useMemo, type CSSProperties } from "react";

import type { ArtworkSwatches } from "./color/artworkSwatches";
import { css, parseHex } from "./color/tone";
import {
  isLyricsColorMode,
  isPlayerBackgroundStyle,
  playerColors,
  playerCssVariables,
  dockControlVariables,
  playerTurnsLight,
  resolveLyricsAccent,
  toggleColorsOn,
  type LyricsColorMode,
  type PlainControlColors,
  type PlayerBackgroundStyle,
  type PlayerColors,
} from "./playerColors";
import type { Rgb } from "./useDominantColor";
import { SETTINGS } from "./settings/schema";
import { darkVariantOf, scopeVariables, type ThemeVariant } from "./themes";
import { useBoolPref, usePreference } from "./usePreference";
import { useTheme } from "./useTheme";

function usePlayerColorPrefs() {
  const [styleValue] = usePreference(SETTINGS.MUSIC_PLAYER_BACKGROUND);
  const [artworkControls] = useBoolPref(SETTINGS.MUSIC_ARTWORK_CONTROL_COLORS);
  const [plainValue] = usePreference(SETTINGS.MUSIC_PLAIN_CONTROL_COLORS);
  const [followLightTheme] = useBoolPref(SETTINGS.MUSIC_PLAYER_FOLLOW_LIGHT_THEME);
  const [lyricsColorValue] = usePreference(SETTINGS.MUSIC_LYRICS_COLOR);
  const style: PlayerBackgroundStyle = isPlayerBackgroundStyle(styleValue) ? styleValue : "blur_gradient";
  const plainControls: PlainControlColors = plainValue === "app_theme" ? "app_theme" : "monochrome";
  const lyricsColor: LyricsColorMode = isLyricsColorMode(lyricsColorValue) ? lyricsColorValue : "neutral";
  return { style, artworkControls, plainControls, followLightTheme, lyricsColor };
}

export interface FullPlayerColors {
  style: PlayerBackgroundStyle;
  colors: PlayerColors;
  lyricsAccent: Rgb;
  /** Theme tokens for the variant the player is drawn in, plus the `--player-*` roles. */
  rootStyle: CSSProperties;
}

/**
 * The full player's colours. It is drawn dark in every theme, as on Android,
 * unless it follows the app (the Default style) or the user turned on the
 * light player for light themes.
 */
export function useFullPlayerColors(swatches: ArtworkSwatches | null): FullPlayerColors {
  const { theme, variant } = useTheme();
  const { style, artworkControls, plainControls, followLightTheme, lyricsColor } = usePlayerColorPrefs();
  const appSurface = parseHex(theme.variants[variant].background) ?? { r: 0, g: 0, b: 0 };
  const light = playerTurnsLight(style, followLightTheme, appSurface);
  const scope: ThemeVariant = style === "default" ? variant : light ? "light" : darkVariantOf(variant);

  return useMemo(() => {
    const colors = playerColors({ swatches, style, app: theme.variants[scope], light, artworkControls, plainControls });
    const dark = scope !== "light";
    const lyricsAccent = resolveLyricsAccent(lyricsColor, { roles: colors.roles, backdrop: colors.backdrop, dark });
    const rootStyle = {
      ...scopeVariables(theme, scope),
      ...playerCssVariables(colors),
      "--player-lyrics-accent": css(lyricsAccent),
      colorScheme: scope === "light" ? "light" : "dark",
    } as CSSProperties;
    return { style, colors, lyricsAccent, rootStyle };
  }, [swatches, style, theme, scope, light, artworkControls, plainControls, lyricsColor]);
}

/** A switched-on toggle in the dock, readable on the dock's own surface. */
export function useDockToggleColors(swatches: ArtworkSwatches | null): CSSProperties {
  const { theme, variant } = useTheme();
  const { artworkControls, plainControls } = usePlayerColorPrefs();
  const app = theme.variants[variant];
  return useMemo(() => {
    const surface = parseHex(app.surfaceContainerHigh) ?? { r: 36, g: 36, b: 36 };
    return toggleColorsOn(surface, swatches, app, artworkControls, plainControls);
  }, [app, swatches, artworkControls, plainControls]);
}

/** The mini player's control colours: the full player's rule, on the bar's surface. */
export function useDockControlColors(swatches: ArtworkSwatches | null): CSSProperties {
  const { theme, variant } = useTheme();
  const { artworkControls, plainControls } = usePlayerColorPrefs();
  const app = theme.variants[variant];
  return useMemo(() => {
    const surface = parseHex(app.surfaceContainerHigh) ?? parseHex(app.background) ?? { r: 36, g: 36, b: 36 };
    return dockControlVariables(surface, swatches, app, artworkControls, plainControls) as CSSProperties;
  }, [app, swatches, artworkControls, plainControls]);
}
