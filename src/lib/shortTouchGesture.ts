import { useEffect, useSyncExternalStore } from "react";

/** Left/right edge width fraction that activates hold-to-2x speed on mobile Shorts. */
export const SHORT_EDGE_ZONE_RATIO = 0.25;

/** How long a center press must stay still before opening the Shorts menu. */
export const SHORT_HOLD_MENU_MS = 800;

/** How long an edge press must stay still before boosting playback speed. */
export const SHORT_HOLD_BOOST_MS = 650;

/** Finger travel that cancels a pending hold so vertical feed swipes stay uninterrupted. */
export const SHORT_HOLD_MOVE_CANCEL_PX = 12;

/** Downward drag distance while holding edge 2x speed to lock playback speed. */
export const SHORT_SPEED_LOCK_DRAG_PX = 64;

export type ShortHoldZone = "edge" | "center";

/**
 * Splits a mobile Short surface horizontally: left/right edges hold for 2x speed,
 * while the middle opens the Shorts menu sheet.
 */
export function classifyShortHoldZone(relativeX: number, width: number): ShortHoldZone {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(relativeX)) return "center";
  const ratio = relativeX / width;
  return ratio <= SHORT_EDGE_ZONE_RATIO || ratio >= 1 - SHORT_EDGE_ZONE_RATIO ? "edge" : "center";
}

/** Whether finger movement before the hold timer fires means the user is swiping instead of holding. */
export function didExceedHoldCancelDistance(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > SHORT_HOLD_MOVE_CANCEL_PX;
}

/** Whether a downward drag while edge-boosting crosses the lock threshold. */
export function didDragDownToLockSpeed(dy: number): boolean {
  return dy >= SHORT_SPEED_LOCK_DRAG_PX;
}

// Session-scoped Clear Screen state shared across Shorts slides while the user stays in /shorts.
let clearScreenState = false;
let mountedPlayers = 0;
const clearScreenListeners = new Set<() => void>();

function notifyClearScreen() {
  for (const listener of clearScreenListeners) listener();
}

export function getShortsClearScreen(): boolean {
  return clearScreenState;
}

export function setShortsClearScreen(next: boolean): void {
  if (clearScreenState === next) return;
  clearScreenState = next;
  notifyClearScreen();
}

function subscribeClearScreen(listener: () => void): () => void {
  clearScreenListeners.add(listener);
  return () => {
    clearScreenListeners.delete(listener);
  };
}

/**
 * Keeps Clear Screen active as the viewer swipes through Shorts slides, and resets it
 * automatically once all mobile Short players unmount (leaving the Shorts feed).
 */
export function useShortsClearScreen(): [boolean, (next: boolean) => void] {
  const clearScreen = useSyncExternalStore(subscribeClearScreen, getShortsClearScreen, getShortsClearScreen);

  useEffect(() => {
    mountedPlayers += 1;
    return () => {
      mountedPlayers = Math.max(0, mountedPlayers - 1);
      if (mountedPlayers === 0 && clearScreenState) {
        clearScreenState = false;
        notifyClearScreen();
      }
    };
  }, []);

  return [clearScreen, setShortsClearScreen];
}
