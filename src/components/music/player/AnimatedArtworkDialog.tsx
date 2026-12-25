import { useState, type FormEvent } from "react";
import { Check, Loader2, Search } from "lucide-react";

import { searchArtworkLoops, type ArtworkSearchResult } from "../../../lib/animatedArtwork";
import {
  setAnimatedArtworkChoice,
  useAnimatedArtworkChoice,
  type AnimatedArtworkChoice,
} from "../../../lib/animatedArtworkChoice";
import { getString, type StringKey } from "../../../lib/i18n/index";
import { artistsText } from "../../../lib/musicFormat";
import type { SongItem } from "../../../types/music";
import { Button } from "../../ui/Button";
import { InfoDialog } from "../../ui/InfoDialog";

interface AnimatedArtworkDialogProps {
  track: SongItem;
  onClose: () => void;
}

const MODES: ReadonlyArray<{ mode: Exclude<AnimatedArtworkChoice["mode"], "custom">; label: StringKey; detail: StringKey }> = [
  { mode: "auto", label: "ios_artwork_mode_auto", detail: "ios_artwork_mode_auto_desc" },
  { mode: "apple", label: "ios_artwork_mode_apple", detail: "ios_artwork_mode_apple_desc" },
  { mode: "music_video", label: "ios_artwork_mode_video", detail: "ios_artwork_mode_video_desc" },
  { mode: "still", label: "ios_artwork_mode_still", detail: "ios_artwork_mode_still_desc" },
];

/** Pick an animated artwork source for one song, keep its cover still, or search another release. */
export function AnimatedArtworkDialog({ track, onClose }: AnimatedArtworkDialogProps) {
  const songId = track.videoId ?? track.id;
  const current = useAnimatedArtworkChoice(songId);
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(() => artistsText(track.artists));
  const [album, setAlbum] = useState(() => track.album?.name ?? "");
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ArtworkSearchResult[]>([]);

  const pickMode = (mode: Exclude<AnimatedArtworkChoice["mode"], "custom">) => {
    setAnimatedArtworkChoice(songId, { mode });
    onClose();
  };

  const pickCustom = (result: ArtworkSearchResult) => {
    setAnimatedArtworkChoice(songId, { mode: "custom", url: result.url, label: result.album || result.title });
    onClose();
  };

  const handleSearch = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() && !artist.trim() && !album.trim()) return;
    setSearching(true);
    setError(null);
    setSearched(true);
    try {
      setResults(await searchArtworkLoops({ title, artist, album }));
    } catch {
      setResults([]);
      setError(getString("ios_artwork_search_failed"));
    } finally {
      setSearching(false);
    }
  };

  return (
    <InfoDialog title={getString("ios_animated_artwork_title")} closeLabel={getString("close")} onClose={onClose}>
      <div className="space-y-4">
        <div className="overflow-hidden rounded-xl bg-surface-container-high/80 divide-y divide-outline-soft/60">
          {MODES.map((option) => {
            const selected = current.mode === option.mode;
            return (
              <button
                key={option.mode}
                type="button"
                aria-pressed={selected}
                onClick={() => pickMode(option.mode)}
                className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-surface-container-highest"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-chrome-neutral-100">{getString(option.label)}</span>
                  <span className="block text-xs text-chrome-neutral-400">{getString(option.detail)}</span>
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>

        <form onSubmit={(e) => void handleSearch(e)} className="space-y-2.5 border-t border-outline-soft/70 pt-3">
          <p className="text-xs font-semibold text-chrome-neutral-400">{getString("ios_artwork_search_heading")}</p>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={getString("ios_artwork_search_title")}
            className="w-full rounded-lg bg-surface-container-high px-3 py-2 text-sm text-chrome-neutral-100 placeholder:text-chrome-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder={getString("ios_artwork_search_artist")}
              className="w-full rounded-lg bg-surface-container-high px-3 py-2 text-sm text-chrome-neutral-100 placeholder:text-chrome-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <input
              type="text"
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              placeholder={getString("ios_artwork_search_album")}
              className="w-full rounded-lg bg-surface-container-high px-3 py-2 text-sm text-chrome-neutral-100 placeholder:text-chrome-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <Button type="submit" variant="tonal" disabled={searching} className="w-full justify-center gap-2">
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {getString("ios_artwork_search_button")}
          </Button>
        </form>

        {error && <p className="text-xs text-chrome-red-300">{error}</p>}
        {!searching && searched && !error && results.length === 0 && (
          <p className="text-xs text-chrome-neutral-400">{getString("ios_artwork_search_empty")}</p>
        )}
        {results.length > 0 && (
          <div className="overflow-hidden rounded-xl bg-surface-container-high/80 divide-y divide-outline-soft/60">
            {results.map((item) => {
              const selected = current.mode === "custom" && current.url === item.url;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickCustom(item)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start hover:bg-surface-container-highest"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-chrome-neutral-100">
                      {item.album || item.title}
                    </span>
                    <span className="block truncate text-xs text-chrome-neutral-400">{item.artist}</span>
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </InfoDialog>
  );
}
