import { beforeEach, describe, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ tapped: null as string | null }));
vi.mock("./api/errors", () => ({
  invokeBackend: vi.fn(async () => {
    const videoId = app.tapped;
    app.tapped = null;
    return videoId;
  }),
}));

import { onNotificationTapped } from "./iosNotifications";

describe("onNotificationTapped", () => {
  let tap: () => void = () => {};
  const listen = async (onTap: () => void) => {
    tap = onTap;
    return () => {};
  };

  beforeEach(() => {
    app.tapped = null;
  });

  it("opens the video whose notification started the app", async () => {
    app.tapped = "cold";
    const open = vi.fn();
    await onNotificationTapped(listen, open);
    expect(open.mock.calls).toEqual([["cold"]]);
  });

  it("opens a video tapped while the app runs, once", async () => {
    const open = vi.fn();
    await onNotificationTapped(listen, open);
    expect(open).not.toHaveBeenCalled();
    app.tapped = "warm";
    tap();
    tap();
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls).toEqual([["warm"]]);
  });
});
