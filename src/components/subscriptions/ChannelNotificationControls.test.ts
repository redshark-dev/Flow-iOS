import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({
  getSetting: vi.fn(),
  setSetting: vi.fn(() => Promise.resolve()),
}));
vi.mock("../../lib/api/db", () => dbMocks);

import { SETTINGS } from "../../lib/settings/schema";
import { useAppSettingsStore } from "../../store/useAppSettingsStore";
import { useNotificationStore } from "../../store/useNotificationStore";
import { ChannelNotificationControls } from "./ChannelNotificationControls";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("ChannelNotificationControls", () => {
  beforeEach(() => {
    dbMocks.setSetting.mockClear();
    useAppSettingsStore.setState({
      loaded: true,
      values: {
        [SETTINGS.NOTIFICATIONS_ENABLED]: "true",
        [SETTINGS.NOTIF_CHANNEL_DEFAULT]: "none",
        [SETTINGS.NOTIF_SHORTS_ENABLED]: "false",
        [SETTINGS.NOTIF_IN_APP_ENABLED]: "true",
        [SETTINGS.NOTIF_SYSTEM_ENABLED]: "false",
        [SETTINGS.SHORTS_CONTENT_ENABLED]: "true",
        [SETTINGS.SUBSCRIPTION_SHOW_SHORTS]: "true",
      },
    });
    useNotificationStore.setState({
      channelNotifications: {},
      channelRules: {},
      channelPrefsLoaded: true,
    });
  });

  it("enables a channel under opt-in default and toggles per-channel Shorts and System overrides", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(MemoryRouter, null, createElement(ChannelNotificationControls, { channelId: "UC42" }))),
    );

    const buttons = () => Array.from(host.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]'));
    // Initially off because default is "none", so sub-toggles stay hidden.
    expect(buttons().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["All", "false"],
      ["None", "true"],
    ]);

    // Turn channel on -> reveals Shorts, In-app, System toggles reflecting global defaults.
    await act(async () => buttons()[0]!.click());
    expect(useNotificationStore.getState().channelNotifications).toEqual({ UC42: true });
    expect(buttons().map((b) => [b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["All", "true"],
      ["None", "false"],
      ["Shorts", "false"],
      ["In-app", "true"],
      ["System", "false"],
    ]);

    // Opt this channel into Shorts and System alerts despite global defaults being off.
    await act(async () => buttons()[2]!.click());
    await act(async () => buttons()[4]!.click());
    expect(useNotificationStore.getState().channelRules).toEqual({ UC42: { shorts: true, system: true } });

    // Toggling Shorts back off clears the override instead of storing a redundant value.
    await act(async () => buttons()[2]!.click());
    expect(useNotificationStore.getState().channelRules).toEqual({ UC42: { system: true } });

    act(() => root.unmount());
    host.remove();
  });
});
