import { useEffect, useState } from "react";
import { DetailRows } from "../ui/DetailRows";
import { InfoDialog } from "../ui/InfoDialog";
import { getString } from "../../lib/i18n/index";
import { readStreamInfoEntry, resolveStreamInfo } from "../../lib/streamResolution";
import { summarizeQualitySizes, type QualitySizeRow } from "../../lib/videoQualitySizes";
import type { VideoSummary } from "../../types/video";

interface VideoDetailsDialogProps {
  video: VideoSummary;
  title: string;
  durationText: string | null;
  publishedText?: string | null;
  whyShown?: string;
  onClose: () => void;
}

/** What the app knows about a video, ids and estimated per-quality data usage included. */
export function VideoDetailsDialog({ video, title, durationText, publishedText, whyShown, onClose }: VideoDetailsDialogProps) {
  const canEstimateSizes = Boolean(video.id) && !video.isLive && !video.isUpcoming;
  const cachedInfo = canEstimateSizes ? readStreamInfoEntry(video.id)?.info : undefined;
  const [qualitySizes, setQualitySizes] = useState<QualitySizeRow[]>(() =>
    cachedInfo ? summarizeQualitySizes(cachedInfo) : [],
  );
  const [loadingSizes, setLoadingSizes] = useState(() => canEstimateSizes && !cachedInfo);

  useEffect(() => {
    if (!canEstimateSizes) {
      setQualitySizes([]);
      setLoadingSizes(false);
      return;
    }
    const existing = readStreamInfoEntry(video.id)?.info;
    if (existing) {
      setQualitySizes(summarizeQualitySizes(existing));
      setLoadingSizes(false);
      return;
    }
    let cancelled = false;
    setLoadingSizes(true);
    void resolveStreamInfo(video.id)
      .then((info) => {
        if (!cancelled) setQualitySizes(summarizeQualitySizes(info));
      })
      .catch(() => {
        if (!cancelled) setQualitySizes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSizes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canEstimateSizes, video.id]);

  const lines: { label: string; value: string | null | undefined; mono?: boolean }[] = [
    { label: getString("details_title"), value: title },
    { label: getString("home_feed_why"), value: whyShown },
    { label: getString("details_channel"), value: video.channelName },
    { label: getString("details_views"), value: video.viewCountText },
    { label: getString("details_duration"), value: durationText },
    { label: getString("details_uploaded"), value: publishedText },
    { label: getString("details_video_id"), value: video.id, mono: true },
    { label: getString("details_channel_id"), value: video.channelId, mono: true },
  ];

  return (
    <InfoDialog title={getString("details_metadata")} closeLabel={getString("close")} onClose={onClose}>
      <DetailRows rows={lines.flatMap((line) => (line.value ? [{ ...line, value: line.value }] : []))} />
      {(loadingSizes || qualitySizes.length > 0) && (
        <div className="mt-4 border-t border-outline-soft/70 pt-3">
          <p className="mb-2 text-xs font-semibold text-chrome-neutral-500">
            {getString("ios_details_quality_sizes")}
          </p>
          {loadingSizes ? (
            <p className="text-xs text-chrome-neutral-400">{getString("ios_details_quality_sizes_loading")}</p>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {qualitySizes.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-high/80 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-chrome-neutral-100">{row.label}</span>
                  <span className="whitespace-nowrap font-mono tabular-nums text-chrome-neutral-300">
                    {getString("ios_quality_size_about", row.formatted)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </InfoDialog>
  );
}
