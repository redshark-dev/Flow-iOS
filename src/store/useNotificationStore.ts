import { create } from "zustand";
import { getSetting, setSetting } from "../lib/api/db";
import {
  clearNotifications,
  deleteNotification,
  getNotifications,
  getUnreadNotificationCount,
  markNotificationsRead,
  restoreNotification,
  type NotificationRecord,
} from "../lib/api/notifications";

const CHANNEL_NOTIFICATIONS_KEY = "subscription_notifications";
const CHANNEL_RULES_KEY = "subscription_notification_rules";

export interface ChannelNotificationRule {
  shorts?: boolean;
  inApp?: boolean;
  system?: boolean;
}

export interface NotificationGlobalDefaults {
  defaultAll: boolean;
  shorts: boolean;
  inApp: boolean;
  system: boolean;
}

export interface EffectiveChannelNotification {
  enabled: boolean;
  shorts: boolean;
  inApp: boolean;
  system: boolean;
  rule: ChannelNotificationRule;
}

export function resolveChannelNotification(
  channelId: string,
  channelNotifications: Record<string, boolean>,
  channelRules: Record<string, ChannelNotificationRule>,
  defaults: NotificationGlobalDefaults,
): EffectiveChannelNotification {
  const cleanId = cleanChannelId(channelId);
  const pref = channelNotifications[cleanId];
  const enabled = pref === undefined ? defaults.defaultAll : pref;
  const rule = channelRules[cleanId] ?? {};
  return {
    enabled,
    shorts: rule.shorts ?? defaults.shorts,
    inApp: rule.inApp ?? defaults.inApp,
    system: rule.system ?? defaults.system,
    rule,
  };
}

interface NotificationState {
  notifications: NotificationRecord[];
  unreadCount: number;
  loading: boolean;
  loaded: boolean;

  channelNotifications: Record<string, boolean>;
  channelRules: Record<string, ChannelNotificationRule>;
  channelPrefsLoaded: boolean;

  loadNotifications: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  prependNotifications: (records: NotificationRecord[]) => void;
  markAllRead: () => Promise<void>;
  removeNotification: (id: number) => Promise<void>;
  /** Undoes a removal, in its old place. */
  restoreRemoved: (notification: NotificationRecord) => Promise<void>;
  clearAll: () => Promise<void>;

  loadChannelPreferences: () => Promise<void>;
  isChannelNotificationEnabled: (channelId: string, defaultAll?: boolean) => boolean;
  setChannelNotification: (channelId: string, enabled: boolean, defaultAll?: boolean) => Promise<void>;
  setChannelRule: (channelId: string, patch: Partial<ChannelNotificationRule>) => Promise<void>;
  setAllChannelNotifications: (channelIds: string[], enabled: boolean, defaultAll?: boolean) => Promise<void>;
}

function cleanChannelId(channelId: string) {
  return channelId.replace("channel:", "");
}

async function persistChannelPreferences(prefs: Record<string, boolean>) {
  await setSetting(CHANNEL_NOTIFICATIONS_KEY, JSON.stringify(prefs));
}

async function persistChannelRules(rules: Record<string, ChannelNotificationRule>) {
  await setSetting(CHANNEL_RULES_KEY, JSON.stringify(rules));
}

function parseChannelRules(raw: string | null): Record<string, ChannelNotificationRule> {
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const result: Record<string, ChannelNotificationRule> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const { shorts, inApp, system } = value as Record<string, unknown>;
    const rule: ChannelNotificationRule = {
      ...(typeof shorts === "boolean" ? { shorts } : {}),
      ...(typeof inApp === "boolean" ? { inApp } : {}),
      ...(typeof system === "boolean" ? { system } : {}),
    };
    if (Object.keys(rule).length > 0) result[cleanChannelId(key)] = rule;
  }
  return result;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  loading: false,
  loaded: false,
  channelNotifications: {},
  channelRules: {},
  channelPrefsLoaded: false,

  loadNotifications: async () => {
    set({ loading: true });
    try {
      const [notifications, unreadCount] = await Promise.all([
        getNotifications(),
        getUnreadNotificationCount(),
      ]);
      set({ notifications, unreadCount, loading: false, loaded: true });
    } catch (error) {
      console.error("Failed to load notifications", error);
      set({ loading: false, loaded: true });
    }
  },

  refreshUnreadCount: async () => {
    try {
      const unreadCount = await getUnreadNotificationCount();
      set({ unreadCount });
    } catch (error) {
      console.error("Failed to refresh unread notification count", error);
    }
  },

  prependNotifications: (records) => {
    if (records.length === 0) return;
    const { notifications } = get();
    const existingIds = new Set(notifications.map((item) => item.id));
    const fresh = records.filter((record) => !existingIds.has(record.id));
    if (fresh.length === 0) return;
    set({
      notifications: [...fresh, ...notifications],
      unreadCount: get().unreadCount + fresh.filter((record) => !record.isRead).length,
    });
  },

  markAllRead: async () => {
    if (get().unreadCount === 0) return;
    set({
      unreadCount: 0,
      notifications: get().notifications.map((item) => ({ ...item, isRead: true })),
    });
    try {
      await markNotificationsRead();
    } catch (error) {
      console.error("Failed to mark notifications read", error);
      await get().loadNotifications();
    }
  },

  removeNotification: async (id) => {
    const previous = get().notifications;
    const target = previous.find((item) => item.id === id);
    set({
      notifications: previous.filter((item) => item.id !== id),
      unreadCount: target && !target.isRead ? Math.max(0, get().unreadCount - 1) : get().unreadCount,
    });
    try {
      await deleteNotification(id);
    } catch (error) {
      console.error("Failed to delete notification", error);
      set({ notifications: previous });
      await get().refreshUnreadCount();
    }
  },

  restoreRemoved: async (notification) => {
    const previous = get().notifications;
    if (previous.some((item) => item.id === notification.id)) return;
    set({
      notifications: [...previous, notification].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id),
      unreadCount: get().unreadCount + (notification.isRead ? 0 : 1),
    });
    try {
      await restoreNotification(notification);
    } catch (error) {
      console.error("Failed to restore notification", error);
      set({ notifications: previous });
      await get().refreshUnreadCount();
    }
  },

  clearAll: async () => {
    const previous = get().notifications;
    set({ notifications: [], unreadCount: 0 });
    try {
      await clearNotifications();
    } catch (error) {
      console.error("Failed to clear notifications", error);
      set({ notifications: previous });
      await get().refreshUnreadCount();
    }
  },

  loadChannelPreferences: async () => {
    try {
      const [prefsJson, rulesJson] = await Promise.all([
        getSetting(CHANNEL_NOTIFICATIONS_KEY),
        getSetting(CHANNEL_RULES_KEY),
      ]);
      const prefs = prefsJson ? (JSON.parse(prefsJson) as Record<string, boolean>) : {};
      const rules = parseChannelRules(rulesJson);
      set({ channelNotifications: prefs, channelRules: rules, channelPrefsLoaded: true });
    } catch (error) {
      console.error("Failed to load channel notification preferences", error);
      set({ channelNotifications: {}, channelRules: {}, channelPrefsLoaded: true });
    }
  },

  isChannelNotificationEnabled: (channelId, defaultAll = true) => {
    const pref = get().channelNotifications[cleanChannelId(channelId)];
    return pref === undefined ? defaultAll : pref;
  },

  setChannelNotification: async (channelId, enabled, defaultAll = true) => {
    const cleanId = cleanChannelId(channelId);
    const next = { ...get().channelNotifications };
    if (enabled === defaultAll) {
      delete next[cleanId];
    } else {
      next[cleanId] = enabled;
    }
    set({ channelNotifications: next });
    try {
      await persistChannelPreferences(next);
    } catch (error) {
      console.error("Failed to persist channel notification preference", error);
    }
  },

  setChannelRule: async (channelId, patch) => {
    const cleanId = cleanChannelId(channelId);
    const next = { ...get().channelRules };
    const merged = { ...next[cleanId], ...patch };
    const cleaned: ChannelNotificationRule = {
      ...(typeof merged.shorts === "boolean" ? { shorts: merged.shorts } : {}),
      ...(typeof merged.inApp === "boolean" ? { inApp: merged.inApp } : {}),
      ...(typeof merged.system === "boolean" ? { system: merged.system } : {}),
    };
    if (Object.keys(cleaned).length === 0) delete next[cleanId];
    else next[cleanId] = cleaned;
    set({ channelRules: next });
    try {
      await persistChannelRules(next);
    } catch (error) {
      console.error("Failed to persist channel notification rules", error);
    }
  },

  setAllChannelNotifications: async (channelIds, enabled, defaultAll = true) => {
    const next = { ...get().channelNotifications };
    for (const channelId of channelIds) {
      const cleanId = cleanChannelId(channelId);
      if (!cleanId) continue;
      if (enabled === defaultAll) delete next[cleanId];
      else next[cleanId] = enabled;
    }
    set({ channelNotifications: next });
    try {
      await persistChannelPreferences(next);
    } catch (error) {
      console.error("Failed to persist bulk channel notification preferences", error);
    }
  },
}));
