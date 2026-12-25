import type { UnlistenFn } from "@tauri-apps/api/event";
import { invokeBackend } from "./api/errors";

/**
 * Hands over the video of a tapped notification. A tap can start the app long before the page listens, so
 * the app keeps the video until it is taken; the event only says that there is one.
 */
export async function onNotificationTapped(
  listenForTaps: (onTap: () => void) => Promise<UnlistenFn>,
  callback: (videoId: string) => void,
): Promise<UnlistenFn> {
  const take = async () => {
    try {
      const videoId = await invokeBackend<string | null>("ios_take_notification_tap");
      if (videoId) callback(videoId);
    } catch (error) {
      console.error("Failed to open the tapped notification", error);
    }
  };
  const unlisten = await listenForTaps(() => void take());
  await take();
  return unlisten;
}
