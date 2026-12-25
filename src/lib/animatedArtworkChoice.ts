import { useEffect, useState } from "react";
import { profileStorage } from "./storage/profileStorage";

export type AnimatedArtworkChoice =
  | { mode: "auto" }
  | { mode: "still" }
  | { mode: "apple" }
  | { mode: "music_video" }
  | { mode: "custom"; url: string; label?: string };

const STORAGE_KEY = "flow_animated_artwork_choices_v1";
const MAX_ENTRIES = 300;
const AUTO: AnimatedArtworkChoice = { mode: "auto" };

interface StoredEntry {
  choice: AnimatedArtworkChoice;
  at: number;
}

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function readAll(): Record<string, StoredEntry> {
  try {
    const raw = profileStorage.getItem(STORAGE_KEY, "profile");
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, StoredEntry>) : {};
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, StoredEntry>): void {
  try {
    const kept = Object.entries(map)
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, MAX_ENTRIES);
    profileStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)), "profile");
  } catch (error) {
    console.warn("Failed to save animated artwork choice", error);
  }
}

export function getAnimatedArtworkChoice(songId: string): AnimatedArtworkChoice {
  if (!songId) return AUTO;
  return readAll()[songId]?.choice ?? AUTO;
}

export function setAnimatedArtworkChoice(songId: string, choice: AnimatedArtworkChoice, now = Date.now()): void {
  if (!songId) return;
  const all = readAll();
  if (choice.mode === "auto") {
    delete all[songId];
  } else {
    all[songId] = { choice, at: now };
  }
  writeAll(all);
  notify();
}

export function clearAnimatedArtworkChoices(): void {
  try {
    profileStorage.removeItem(STORAGE_KEY, "profile");
  } catch {
    // ignore
  }
  notify();
}

export function useAnimatedArtworkChoice(songId: string): AnimatedArtworkChoice {
  const [choice, setChoice] = useState<AnimatedArtworkChoice>(() => getAnimatedArtworkChoice(songId));

  useEffect(() => {
    setChoice(getAnimatedArtworkChoice(songId));
    const onChange = () => setChoice(getAnimatedArtworkChoice(songId));
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, [songId]);

  return choice;
}
