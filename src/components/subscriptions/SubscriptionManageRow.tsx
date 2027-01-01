import { useRef, useState } from "react";
import type React from "react";
import { BellOff, BellRing, GripVertical, Pin, PinOff } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { alignToEnd } from "../../lib/direction";
import { getString } from "../../lib/i18n/index";
import { sortableRowStyle } from "../../lib/sortableList";
import type { SubscribedChannel } from "../../store/useSubscriptionStore";
import type { ChannelDetails } from "../../types/video";
import { AnchoredPortalMenu, type MenuAnchor } from "../ui/AnchoredPortalMenu";
import { AvatarMusicBadge } from "../ui/AvatarMusicBadge";
import { Button } from "../ui/Button";
import { ChannelAvatarImage, getAvatarUrl } from "./ChannelAvatarImage";
import {
  ChannelNotificationControls,
  useEffectiveChannelNotification,
} from "./ChannelNotificationControls";

export interface SubscriptionManageRowProps {
  channel: SubscribedChannel;
  details?: ChannelDetails;
  pinned: boolean;
  /** Shows a drag handle; the row must sit in a SortableContext. */
  draggable: boolean;
  notificationsOn: boolean;
  onTogglePin: (channelId: string) => void;
  onSetNotification: (channelId: string, enabled: boolean) => void;
  onOpenChannel: (channel: SubscribedChannel) => void;
  onUnsubscribe: (channelId: string) => void;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function RowBody({
  channel,
  details,
  pinned,
  onTogglePin,
  onOpenChannel,
  onUnsubscribe,
  handle,
}: Omit<SubscriptionManageRowProps, "draggable"> & { handle?: React.ReactNode }) {
  const avatarUrl = getAvatarUrl(channel.avatarUrl) || getAvatarUrl(details?.avatarUrl);
  const bellRef = useRef<HTMLSpanElement>(null);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const notif = useEffectiveChannelNotification(channel.id);
  const toggleMenu = () => {
    if (menuAnchor) {
      setMenuAnchor(null);
      return;
    }
    const rect = bellRef.current?.getBoundingClientRect();
    if (rect) setMenuAnchor({ top: rect.bottom + 8, ...alignToEnd(rect) });
  };
  return (
    <>
      {handle}
      <span className="relative shrink-0">
        <button
          type="button"
          onClick={() => onOpenChannel(channel)}
          className={`flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-surface-container-high text-sm font-semibold text-chrome-neutral-400 ${FOCUS}`}
        >
          {avatarUrl ? <ChannelAvatarImage src={avatarUrl} name={channel.name} /> : channel.name.charAt(0).toUpperCase()}
        </button>
        {channel.isMusic && <AvatarMusicBadge size="md" />}
      </span>

      <button type="button" onClick={() => onOpenChannel(channel)} className={`min-w-0 flex-1 text-start ${FOCUS}`}>
        <div dir="auto" className="line-clamp-1 text-sm font-medium text-chrome-neutral-100">{channel.name}</div>
        <div className="line-clamp-1 text-xs text-chrome-neutral-400">
          {channel.subscriberCountText || details?.subscriberCountText || getString("subscriptions_subscribers_unavailable")}
        </div>
      </button>

      <Button
        variant="ghost"
        size="sm"
        title={getString(pinned ? "subscriptions_unpin" : "subscriptions_pin")}
        aria-label={getString(pinned ? "subscriptions_unpin" : "subscriptions_pin")}
        aria-pressed={pinned}
        className={pinned ? "text-[var(--color-primary)]" : "text-chrome-neutral-400"}
        onClick={() => onTogglePin(channel.id)}
      >
        {pinned ? <PinOff size={16} /> : <Pin size={16} />}
      </Button>

      <span ref={bellRef} className="inline-flex shrink-0">
        <Button
          variant="ghost"
          size="sm"
          title={getString(notif.active ? "subscription_notifications_on" : "subscription_notifications_off")}
          aria-haspopup="menu"
          aria-expanded={menuAnchor !== null}
          aria-pressed={notif.active}
          className={notif.active ? "text-[var(--color-primary)]" : "text-chrome-neutral-400"}
          onClick={toggleMenu}
        >
          {notif.active ? <BellRing size={16} /> : <BellOff size={16} />}
        </Button>
      </span>
      {menuAnchor && (
        <AnchoredPortalMenu
          anchor={menuAnchor}
          onClose={() => setMenuAnchor(null)}
          className="z-[70] w-60 overflow-hidden rounded-xl border border-outline-soft bg-surface-container-high py-1.5"
        >
          <ChannelNotificationControls
            channelId={channel.id}
            onDisable={() => setMenuAnchor(null)}
            onNavigateSettings={() => setMenuAnchor(null)}
          />
        </AnchoredPortalMenu>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="text-chrome-red-400 hover:bg-chrome-red-950/30"
        onClick={() => onUnsubscribe(channel.id)}
      >
        {getString("subscriptions_unsubscribe")}
      </Button>
    </>
  );
}

const ROW = "flex items-center gap-4 py-3 pe-4 transition-colors duration-200 ease-out";

function SortableManageRow(props: Omit<SubscriptionManageRowProps, "draggable">) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: props.channel.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={sortableRowStyle(transform, transition)}
      className={`${ROW} ps-2 ${isDragging ? "relative z-10 bg-surface-container-high" : "hover:bg-surface-container"}`}
    >
      <RowBody
        {...props}
        handle={
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={getString("subscriptions_drag", props.channel.name)}
            className={`-me-2 grid h-8 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-full text-chrome-neutral-500 transition-colors duration-200 ease-out hover:text-chrome-neutral-200 active:cursor-grabbing ${FOCUS}`}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        }
      />
    </div>
  );
}

/** One followed channel in Manage: open, pin, notifications, unfollow, and a handle when the list can be reordered. */
export function SubscriptionManageRow({ draggable, ...props }: SubscriptionManageRowProps) {
  if (draggable) return <SortableManageRow {...props} />;
  return (
    <div className={`${ROW} ps-4 hover:bg-surface-container`}>
      <RowBody {...props} />
    </div>
  );
}
