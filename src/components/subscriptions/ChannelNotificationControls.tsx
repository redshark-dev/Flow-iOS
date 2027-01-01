import type React from "react";
import { Bell, BellOff, BellRing, Check, Clapperboard, Smartphone } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getString } from "../../lib/i18n/index";
import { SETTINGS } from "../../lib/settings/schema";
import { useShortsEnabled } from "../../lib/useShortsContent";
import { useAppSettingsStore } from "../../store/useAppSettingsStore";
import {
  resolveChannelNotification,
  useNotificationStore,
  type NotificationGlobalDefaults,
} from "../../store/useNotificationStore";

export function useNotificationGlobalDefaults(): NotificationGlobalDefaults {
  const shortsEnabled = useShortsEnabled();
  const defaultAll = useAppSettingsStore((s) => s.values[SETTINGS.NOTIF_CHANNEL_DEFAULT] !== "none");
  const subShorts = useAppSettingsStore((s) => s.values[SETTINGS.SUBSCRIPTION_SHOW_SHORTS] !== "false");
  const notifShorts = useAppSettingsStore((s) => s.values[SETTINGS.NOTIF_SHORTS_ENABLED] !== "false");
  const inApp = useAppSettingsStore((s) => s.values[SETTINGS.NOTIF_IN_APP_ENABLED] !== "false");
  const system = useAppSettingsStore((s) => s.values[SETTINGS.NOTIF_SYSTEM_ENABLED] !== "false");
  return {
    defaultAll,
    shorts: shortsEnabled && subShorts && notifShorts,
    inApp,
    system,
  };
}

export function useEffectiveChannelNotification(channelId: string) {
  const defaults = useNotificationGlobalDefaults();
  const allNotificationsOn = useAppSettingsStore((s) => s.values[SETTINGS.NOTIFICATIONS_ENABLED] !== "false");
  const channelNotifications = useNotificationStore((s) => s.channelNotifications);
  const channelRules = useNotificationStore((s) => s.channelRules);
  const resolved = resolveChannelNotification(channelId, channelNotifications, channelRules, defaults);
  return {
    ...resolved,
    defaults,
    allNotificationsOn,
    active: allNotificationsOn && resolved.enabled && (resolved.inApp || resolved.system),
  };
}

function ControlRow({
  icon,
  label,
  selected,
  onSelect,
}: {
  icon: React.ReactNode;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={selected}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      className="flex w-full items-center gap-3 px-3.5 py-2 text-start text-sm text-chrome-zinc-300 transition-colors duration-200 ease-out hover:bg-chrome-zinc-800 hover:text-chrome-zinc-100"
    >
      <span className="grid h-4 w-4 shrink-0 place-items-center text-chrome-neutral-400">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {selected && <Check size={16} className="shrink-0 text-[var(--color-primary)]" />}
    </button>
  );
}

/** Per-channel notification controls shared by SubscribeButton and SubscriptionsManage. */
export function ChannelNotificationControls({
  channelId,
  onEnable,
  onDisable,
  onNavigateSettings,
}: {
  channelId: string;
  onEnable?: () => void;
  onDisable?: () => void;
  onNavigateSettings?: () => void;
}) {
  const navigate = useNavigate();
  const state = useEffectiveChannelNotification(channelId);
  const { setChannelNotification, setChannelRule } = useNotificationStore.getState();

  const toggleRule = (key: "shorts" | "inApp" | "system") => {
    const next = !state[key];
    void setChannelRule(channelId, { [key]: next === state.defaults[key] ? undefined : next });
  };

  return (
    <>
      <div className="px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-chrome-neutral-500">
        {getString("subscription_notifications_label")}
      </div>

      <ControlRow
        icon={<BellRing size={16} />}
        label={getString("subscription_notifications_all")}
        selected={state.enabled}
        onSelect={() => {
          void setChannelNotification(channelId, true, state.defaults.defaultAll);
          onEnable?.();
        }}
      />
      <ControlRow
        icon={<BellOff size={16} />}
        label={getString("subscription_notifications_none")}
        selected={!state.enabled}
        onSelect={() => {
          void setChannelNotification(channelId, false, state.defaults.defaultAll);
          onDisable?.();
        }}
      />

      {state.enabled && (
        <div className="mt-1 border-t border-chrome-neutral-800/80 pt-1">
          <ControlRow
            icon={<Clapperboard size={15} />}
            label={getString("subscription_notifications_shorts")}
            selected={state.shorts}
            onSelect={() => toggleRule("shorts")}
          />
          <ControlRow
            icon={<Bell size={15} />}
            label={getString("subscription_notifications_in_app")}
            selected={state.inApp}
            onSelect={() => toggleRule("inApp")}
          />
          <ControlRow
            icon={<Smartphone size={15} />}
            label={getString("subscription_notifications_system")}
            selected={state.system}
            onSelect={() => toggleRule("system")}
          />
        </div>
      )}

      {!state.allNotificationsOn && (
        <div className="px-3.5 pb-2 pt-1 text-xs leading-relaxed text-chrome-neutral-400">
          {getString("subscription_notifications_master_off")}{" "}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onNavigateSettings?.();
              navigate("/settings", { state: { settingsCategory: "subscriptions", page: "notifications" } });
            }}
            className="font-medium text-chrome-neutral-200 underline underline-offset-2 transition-colors duration-200 ease-out hover:text-chrome-neutral-100"
          >
            {getString("subscription_notifications_open_settings")}
          </button>
        </div>
      )}
    </>
  );
}
