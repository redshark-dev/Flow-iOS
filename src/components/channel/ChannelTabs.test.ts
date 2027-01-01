import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/adaptive/runtime", () => ({ IS_ADAPTIVE_LAYOUT: true }));

import type { ChannelTab } from "../../types/video";
import { ChannelTabs } from "./ChannelTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TABS: ChannelTab[] = [
  { kind: "home", title: "Home", params: null, selected: true },
  { kind: "videos", title: "Videos", params: "v", selected: false },
  { kind: "shorts", title: "Shorts", params: "s", selected: false },
  { kind: "playlists", title: "Playlists", params: "p", selected: false },
  { kind: "podcasts", title: "Podcasts", params: "pod", selected: false },
];

describe("ChannelTabs (mobile adaptive)", () => {
  it("renders full-width scrollbar-free tabs without an inline search button when closed", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onTabChange = vi.fn();

    await act(async () =>
      root.render(
        createElement(ChannelTabs, {
          tabs: TABS,
          activeKind: "home",
          onTabChange,
          searchQuery: "",
          onSearchQueryChange: vi.fn(),
          onSearchSubmit: vi.fn(),
          onSearchClear: vi.fn(),
          searchOpen: false,
          onSearchOpenChange: vi.fn(),
        }),
      ),
    );

    const tablist = host.querySelector<HTMLElement>('[role="tablist"]');
    expect(tablist).not.toBeNull();
    expect(tablist!.className).toContain("[scrollbar-width:none]");
    expect(tablist!.className).toContain("[&::-webkit-scrollbar]:hidden");
    expect(tablist!.className).not.toContain("no-scrollbar");
    expect(host.querySelector("input")).toBeNull();

    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs).toHaveLength(TABS.length);
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");

    await act(async () => tabs[1]!.click());
    expect(onTabChange).toHaveBeenCalledWith(TABS[1]);

    act(() => root.unmount());
    host.remove();
  });

  it("shows and dismisses the inline search bar when toggled from ChannelHero", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onSearchClear = vi.fn();
    const onSearchOpenChange = vi.fn();

    await act(async () =>
      root.render(
        createElement(ChannelTabs, {
          tabs: TABS,
          activeKind: "home",
          onTabChange: vi.fn(),
          searchQuery: "",
          onSearchQueryChange: vi.fn(),
          onSearchSubmit: vi.fn(),
          onSearchClear,
          searchOpen: true,
          onSearchOpenChange,
        }),
      ),
    );

    const input = host.querySelector<HTMLInputElement>("input");
    expect(input).not.toBeNull();

    const clearBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
    expect(clearBtn).not.toBeNull();
    await act(async () => clearBtn!.click());
    expect(onSearchClear).toHaveBeenCalledTimes(1);
    expect(onSearchOpenChange).toHaveBeenCalledWith(false);

    act(() => root.unmount());
    host.remove();
  });
});
