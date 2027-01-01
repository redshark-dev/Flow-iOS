use std::collections::{HashMap, HashSet};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
#[cfg(not(windows))]
use tauri_plugin_notification::NotificationExt;

use crate::api::innertube::transport::block::in_background;
use crate::db;
use crate::errors::AppResult;
use crate::models::video::VideoSummary;
use crate::services::subscription_feed::reels::reel_ids;
use crate::services::subscription_feed::rss::{fetch_rss, parse_rss_feed};
use crate::services::youtube_service::YoutubeService;

use crate::services::upcoming_reminders;

pub const NEW_NOTIFICATIONS_EVENT: &str = "notifications://new";
pub const ACTIVATE_NOTIFICATION_EVENT: &str = "notifications://activate";

const MAX_NATIVE_TOASTS: usize = 8;

const KEY_SUBSCRIPTIONS: &str = "subscriptions";
const KEY_CHANNEL_NOTIFICATIONS: &str = "subscription_notifications";
const KEY_CHANNEL_RULES: &str = "subscription_notification_rules";
const KEY_CHANNEL_DEFAULT: &str = "notif_channel_default";
const KEY_MASTER_ENABLED: &str = "notifications_enabled";
const KEY_IN_APP_ENABLED: &str = "notif_in_app_enabled";
const KEY_SYSTEM_ENABLED: &str = "notif_system_enabled";
const KEY_INTERVAL_MINUTES: &str = "notif_check_interval_minutes";
const KEY_SHORTS_CONTENT: &str = "shorts_content_enabled";
const KEY_SUBSCRIPTION_SHORTS: &str = "subscription_show_shorts";
const KEY_NOTIFY_SHORTS: &str = "notif_shorts_enabled";

const KIND_NEW_VIDEO: &str = "NEW_VIDEO";
const KIND_NEW_SHORT: &str = "NEW_SHORT";
const MAX_NEW_PER_CHANNEL: usize = 5;

const DEFAULT_INTERVAL_MINUTES: u64 = 360;
const MIN_INTERVAL_MINUTES: u64 = 15;
const STARTUP_DELAY_SECS: u64 = 20;
const CHANNEL_CHUNK: usize = 10;

#[derive(serde::Deserialize)]
struct StoredSubscription {
    id: String,
    #[serde(default)]
    name: Option<String>,
}

#[derive(Debug, Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ChannelRule {
    shorts: Option<bool>,
    in_app: Option<bool>,
    system: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Delivery {
    in_app: bool,
    system: bool,
}

impl Delivery {
    fn any(self) -> bool {
        self.in_app || self.system
    }

    fn merge(&mut self, other: Self) {
        self.in_app |= other.in_app;
        self.system |= other.system;
    }
}

struct TargetedNotification {
    entry: PendingNotification,
    delivery: Delivery,
}

#[derive(Clone)]
pub(crate) struct PendingNotification {
    pub(crate) video_id: String,
    pub(crate) title: String,
    pub(crate) channel_id: Option<String>,
    pub(crate) channel_name: String,
    pub(crate) thumbnail_url: Option<String>,
    pub(crate) published_text: Option<String>,
    pub(crate) kind: &'static str,
}

fn now_millis() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Whether notifications are on at all (master switch plus at least one active delivery target).
pub(crate) async fn notifications_on(pool: &sqlx::SqlitePool) -> bool {
    if !setting_is_on(pool, KEY_MASTER_ENABLED).await {
        return false;
    }
    let global = global_delivery(pool).await;
    if global.any() {
        return true;
    }
    load_channel_rules(pool)
        .await
        .values()
        .any(|rule| rule.in_app == Some(true) || rule.system == Some(true))
}

async fn interval_minutes(pool: &sqlx::SqlitePool) -> u64 {
    db::settings::get_setting(pool, KEY_INTERVAL_MINUTES)
        .await
        .ok()
        .flatten()
        .and_then(|value| value.trim().parse::<u64>().ok())
        .unwrap_or(DEFAULT_INTERVAL_MINUTES)
        .max(MIN_INTERVAL_MINUTES)
}

async fn load_subscriptions(pool: &sqlx::SqlitePool) -> Vec<StoredSubscription> {
    let Ok(Some(json)) = db::settings::get_setting(pool, KEY_SUBSCRIPTIONS).await else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<StoredSubscription>>(&json).unwrap_or_default()
}

async fn load_enabled_map(pool: &sqlx::SqlitePool) -> HashMap<String, bool> {
    let Ok(Some(json)) = db::settings::get_setting(pool, KEY_CHANNEL_NOTIFICATIONS).await else {
        return HashMap::new();
    };
    serde_json::from_str::<HashMap<String, bool>>(&json).unwrap_or_default()
}

async fn load_channel_rules(pool: &sqlx::SqlitePool) -> HashMap<String, ChannelRule> {
    let Ok(Some(json)) = db::settings::get_setting(pool, KEY_CHANNEL_RULES).await else {
        return HashMap::new();
    };
    serde_json::from_str::<HashMap<String, ChannelRule>>(&json).unwrap_or_default()
}

async fn channel_default_all(pool: &sqlx::SqlitePool) -> bool {
    !matches!(
        db::settings::get_setting(pool, KEY_CHANNEL_DEFAULT).await,
        Ok(Some(ref value)) if value.trim() == "none"
    )
}

async fn global_delivery(pool: &sqlx::SqlitePool) -> Delivery {
    Delivery {
        in_app: setting_is_on(pool, KEY_IN_APP_ENABLED).await,
        system: setting_is_on(pool, KEY_SYSTEM_ENABLED).await,
    }
}

/// Resolves whether `channel_id` should be checked, whether Shorts are announced, and which
/// delivery targets (in-app inbox and/or OS system notifications) apply.
fn resolve_channel_policy(
    channel_id: &str,
    enabled_map: &HashMap<String, bool>,
    rules: &HashMap<String, ChannelRule>,
    default_all: bool,
    global_shorts: bool,
    global_delivery: Delivery,
) -> Option<(bool, Delivery)> {
    let channel_enabled = enabled_map.get(channel_id).copied().unwrap_or(default_all);
    if !channel_enabled {
        return None;
    }
    let rule = rules.get(channel_id);
    let delivery = Delivery {
        in_app: rule.and_then(|r| r.in_app).unwrap_or(global_delivery.in_app),
        system: rule.and_then(|r| r.system).unwrap_or(global_delivery.system),
    };
    if !delivery.any() {
        return None;
    }
    let announce_shorts = rule.and_then(|r| r.shorts).unwrap_or(global_shorts);
    Some((announce_shorts, delivery))
}

fn push_unique_targeted(
    pending: &mut Vec<TargetedNotification>,
    seen: &mut HashMap<String, Option<usize>>,
    entry: PendingNotification,
    delivery: Delivery,
) {
    match seen.get(&entry.video_id) {
        Some(Some(idx)) => {
            if let Some(existing) = pending.get_mut(*idx) {
                existing.delivery.merge(delivery);
            }
        }
        Some(None) => {}
        None => {
            seen.insert(entry.video_id.clone(), Some(pending.len()));
            pending.push(TargetedNotification { entry, delivery });
        }
    }
}

async fn setting_is_on(pool: &sqlx::SqlitePool, key: &str) -> bool {
    !matches!(
        db::settings::get_setting(pool, key).await,
        Ok(Some(ref value)) if value == "false"
    )
}

/// The uploads newer than the last one announced, newest first: none on a first look at the channel,
/// and only the latest when the last one has left the feed.
fn new_entries_since(entries: &[VideoSummary], last_video_id: Option<&str>) -> Vec<VideoSummary> {
    let Some(last) = last_video_id else {
        return Vec::new();
    };
    match entries.iter().position(|video| video.id == last) {
        Some(index) => entries[..index.min(MAX_NEW_PER_CHANNEL)].to_vec(),
        None => entries.iter().take(1).cloned().collect(),
    }
}

/// A Short is announced only under both the Shorts switch and the alerts one; an upload not known to
/// be a Short always is.
fn should_announce(video: &VideoSummary, reels: &HashSet<String>, announce_shorts: bool) -> bool {
    announce_shorts || !(video.is_short || reels.contains(&video.id))
}

async fn check_channel(
    yt: &YoutubeService,
    client: &reqwest::Client,
    pool: &sqlx::SqlitePool,
    sub: &StoredSubscription,
    announce_shorts: bool,
) -> AppResult<Vec<PendingNotification>> {
    let Ok(xml) = fetch_rss(client, &sub.id).await else {
        return Ok(Vec::new());
    };

    let feed = parse_rss_feed(&sub.id, &xml);
    let feed_name = feed.channel_name;
    let unclassified = feed.unclassified;
    // A premiere is announced when it airs, and members-only uploads cannot be played.
    let mut uploads: Vec<(i64, VideoSummary)> = feed
        .videos
        .into_iter()
        .filter(|(_, video)| !video.is_members_only && !video.is_upcoming)
        .collect();
    uploads.sort_by_key(|(published, _)| std::cmp::Reverse(*published));
    let entries: Vec<VideoSummary> = uploads.into_iter().map(|(_, video)| video).collect();
    let Some(latest_id) = entries.first().map(|video| video.id.clone()) else {
        return Ok(Vec::new());
    };

    let previous = db::notifications::get_watermark(pool, &sub.id).await?;
    if previous.as_deref() == Some(latest_id.as_str()) {
        return Ok(Vec::new());
    }

    db::notifications::set_watermark(pool, &sub.id, &latest_id, now_millis()).await?;
    let fresh = new_entries_since(&entries, previous.as_deref());
    // The tab is a heavy look, only worth it when a Short would be held back and the feed can't say.
    let reels = if !announce_shorts && fresh.iter().any(|video| unclassified.contains(&video.id)) {
        reel_ids(yt, &sub.id).await.unwrap_or_default()
    } else {
        HashSet::new()
    };

    Ok(fresh
        .into_iter()
        .filter(|video| should_announce(video, &reels, announce_shorts))
        .map(|video| {
            let channel_name = sub
                .name
                .clone()
                .filter(|value| !value.trim().is_empty())
                .or_else(|| feed_name.clone())
                .unwrap_or_else(|| video.channel_name.clone());
            PendingNotification {
                kind: if video.is_short {
                    KIND_NEW_SHORT
                } else {
                    KIND_NEW_VIDEO
                },
                video_id: video.id,
                title: video.title,
                channel_id: Some(sub.id.clone()),
                channel_name,
                thumbnail_url: video.thumbnail_url,
                published_text: video.published_text,
            }
        })
        .collect())
}

#[cfg(windows)]
async fn download_thumbnail(
    client: &reqwest::Client,
    video_id: &str,
) -> Option<std::path::PathBuf> {
    let url = format!("https://i.ytimg.com/vi/{video_id}/mqdefault.jpg");
    let bytes = client.get(url).send().await.ok()?.bytes().await.ok()?;
    if bytes.is_empty() {
        return None;
    }
    let path = std::env::temp_dir().join(format!("flow-toast-{video_id}.jpg"));
    tokio::fs::write(&path, &bytes).await.ok()?;
    Some(path)
}

#[cfg(windows)]
async fn post_native_toast(
    app: &AppHandle,
    client: &reqwest::Client,
    pending: &[PendingNotification],
) {
    use crate::services::win_notify::{self, ToastCard};

    for entry in pending.iter().take(MAX_NATIVE_TOASTS) {
        // Movies & TV notifications carry a title id, which has no YouTube thumbnail.
        let thumbnail = if crate::titles::id::is_title_id(&entry.video_id) {
            None
        } else {
            download_thumbnail(client, &entry.video_id).await
        };
        win_notify::show(
            app,
            &ToastCard {
                video_id: &entry.video_id,
                title: &entry.channel_name,
                body: &entry.title,
                thumbnail: thumbnail.as_deref(),
            },
        );
    }
}

#[cfg(not(windows))]
async fn post_native_toast(
    app: &AppHandle,
    _client: &reqwest::Client,
    pending: &[PendingNotification],
) {
    for entry in pending.iter().take(MAX_NATIVE_TOASTS) {
        if let Err(error) = app
            .notification()
            .builder()
            .title(&entry.channel_name)
            .body(&entry.title)
            .show()
        {
            tracing::warn!(%error, "Failed to post native subscription notification");
        }
    }
}

pub async fn poll_subscriptions(app: &AppHandle, pool: &sqlx::SqlitePool) -> AppResult<usize> {
    if !notifications_on(pool).await {
        return Ok(0);
    }

    let enabled = load_enabled_map(pool).await;
    let rules = load_channel_rules(pool).await;
    let default_all = channel_default_all(pool).await;
    let global_shorts = setting_is_on(pool, KEY_SHORTS_CONTENT).await
        && setting_is_on(pool, KEY_SUBSCRIPTION_SHORTS).await
        && setting_is_on(pool, KEY_NOTIFY_SHORTS).await;
    let global = global_delivery(pool).await;
    let targets: Vec<(StoredSubscription, bool, Delivery)> = load_subscriptions(pool)
        .await
        .into_iter()
        .filter_map(|sub| {
            let (announce_shorts, delivery) = resolve_channel_policy(
                &sub.id,
                &enabled,
                &rules,
                default_all,
                global_shorts,
                global,
            )?;
            Some((sub, announce_shorts, delivery))
        })
        .collect();

    if targets.is_empty() {
        return Ok(0);
    }
    let any_system_target = targets.iter().any(|(_, _, delivery)| delivery.system);
    let _ = any_system_target;

    let client = crate::api::http::shared_client();
    let yt = app.state::<YoutubeService>();
    let yt_ref: &YoutubeService = &yt;
    let mut pending: Vec<TargetedNotification> = Vec::new();
    let mut seen: HashMap<String, Option<usize>> = HashMap::new();
    for chunk in targets.chunks(CHANNEL_CHUNK) {
        let fetches = chunk.iter().map(|(sub, announce_shorts, delivery)| {
            let (announce_shorts, delivery) = (*announce_shorts, *delivery);
            async move { (check_channel(yt_ref, client, pool, sub, announce_shorts).await, delivery) }
        });
        for (result, delivery) in futures_util::future::join_all(fetches).await {
            match result {
                // A collaboration two followed channels both list must still notify once,
                // keeping the union of both channels' delivery targets.
                Ok(entries) => {
                    for entry in entries {
                        push_unique_targeted(&mut pending, &mut seen, entry, delivery);
                    }
                }
                Err(error) => tracing::warn!(%error, "Subscription channel check failed"),
            }
        }
    }

    deliver_targeted(app, pool, &pending).await
}

/// Keeps these in the inbox and/or shows them as system notifications according to global settings.
pub(crate) async fn deliver(
    app: &AppHandle,
    pool: &sqlx::SqlitePool,
    pending: &[PendingNotification],
) -> AppResult<usize> {
    if pending.is_empty() {
        return Ok(0);
    }
    let delivery = global_delivery(pool).await;
    if !delivery.any() {
        return Ok(0);
    }
    let targeted: Vec<TargetedNotification> = pending
        .iter()
        .cloned()
        .map(|entry| TargetedNotification { entry, delivery })
        .collect();
    deliver_targeted(app, pool, &targeted).await
}

async fn deliver_targeted(
    app: &AppHandle,
    pool: &sqlx::SqlitePool,
    pending: &[TargetedNotification],
) -> AppResult<usize> {
    if pending.is_empty() {
        return Ok(0);
    }

    let client = crate::api::http::shared_client();
    let created_at = now_millis();
    let mut created: Vec<db::notifications::NotificationRecord> = Vec::with_capacity(pending.len());
    for entry in pending.iter().filter(|item| item.delivery.in_app).map(|item| &item.entry) {
        let record = db::notifications::NewNotification {
            video_id: entry.video_id.clone(),
            title: entry.title.clone(),
            channel_id: entry.channel_id.clone(),
            channel_name: entry.channel_name.clone(),
            thumbnail_url: entry.thumbnail_url.clone(),
            published_text: entry.published_text.clone(),
            kind: entry.kind,
            created_at,
        };
        match db::notifications::insert_notification(pool, &record).await {
            Ok(id) => created.push(db::notifications::NotificationRecord {
                id,
                video_id: record.video_id,
                title: record.title,
                channel_id: record.channel_id,
                channel_name: record.channel_name,
                thumbnail_url: record.thumbnail_url,
                published_text: record.published_text,
                kind: record.kind.to_string(),
                is_read: false,
                created_at,
            }),
            Err(error) => tracing::warn!(%error, "Failed to store notification"),
        }
    }

    if !created.is_empty() {
        if let Err(error) = app.emit(NEW_NOTIFICATIONS_EVENT, &created) {
            tracing::warn!(%error, "Failed to emit new-notifications event");
        }
    }
    let system_pending: Vec<PendingNotification> = pending
        .iter()
        .filter(|item| item.delivery.system)
        .map(|item| item.entry.clone())
        .collect();
    if !system_pending.is_empty() {
        post_native_toast(app, client, &system_pending).await;
    }

    let system_only = pending.iter().filter(|item| item.delivery.system && !item.delivery.in_app).count();
    Ok(created.len() + system_only)
}

/// Spawns the resident poll loop. Reads the interval from settings each cycle so
/// changes take effect on the next pass without a restart.
pub fn spawn_poll_loop(app: AppHandle, pool: sqlx::SqlitePool) {
    upcoming_reminders::spawn_loop(app.clone(), pool.clone());
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(STARTUP_DELAY_SECS)).await;
        loop {
            match in_background(poll_subscriptions(&app, &pool)).await {
                Ok(count) if count > 0 => {
                    tracing::info!("Subscription poll created {count} notification(s)");
                }
                Ok(_) => {}
                Err(error) => tracing::error!(%error, "Subscription poll pass failed"),
            }
            match in_background(crate::titles::air_notify::poll(&app, &pool)).await {
                Ok(count) if count > 0 => {
                    tracing::info!("Movies & TV reminders created {count} notification(s)");
                }
                Ok(_) => {}
                Err(error) => tracing::warn!(%error, "Movies & TV reminder pass failed"),
            }
            let minutes = interval_minutes(&pool).await;
            tokio::time::sleep(Duration::from_secs(minutes.saturating_mul(60))).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video(id: &str) -> VideoSummary {
        VideoSummary {
            id: id.to_string(),
            ..VideoSummary::default()
        }
    }

    fn ids(videos: &[VideoSummary]) -> Vec<&str> {
        videos.iter().map(|video| video.id.as_str()).collect()
    }

    #[test]
    fn a_first_look_announces_nothing_and_a_later_one_what_came_since() {
        let entries = [video("c"), video("b"), video("a")];
        assert!(new_entries_since(&entries, None).is_empty());
        assert!(new_entries_since(&entries, Some("c")).is_empty());
        assert_eq!(ids(&new_entries_since(&entries, Some("a"))), ["c", "b"]);
    }

    #[test]
    fn a_last_upload_gone_from_the_feed_announces_only_the_latest() {
        let entries = [video("c"), video("b")];
        assert_eq!(ids(&new_entries_since(&entries, Some("gone"))), ["c"]);
    }

    #[test]
    fn a_burst_is_capped() {
        let entries: Vec<VideoSummary> = (0..9).map(|i| video(&format!("v{i}"))).collect();
        assert_eq!(
            new_entries_since(&entries, Some("v8")).len(),
            MAX_NEW_PER_CHANNEL
        );
    }

    #[test]
    fn shorts_are_held_back_unless_both_switches_allow_them() {
        let mut short = video("short");
        short.is_short = true;
        let plain = video("plain");
        let tab_says = video("reel");
        let reels = HashSet::from(["reel".to_string()]);
        assert!(should_announce(&short, &reels, true));
        assert!(!should_announce(&short, &reels, false));
        assert!(!should_announce(&tab_says, &reels, false));
        assert!(should_announce(&plain, &reels, false));
    }

    #[test]
    fn channel_default_none_only_checks_explicitly_enabled_channels() {
        let enabled = HashMap::from([("UC_ON".to_string(), true)]);
        let rules = HashMap::new();
        let both = Delivery { in_app: true, system: true };
        assert_eq!(resolve_channel_policy("UC_ON", &enabled, &rules, false, false, both), Some((false, both)));
        assert_eq!(resolve_channel_policy("UC_OTHER", &enabled, &rules, false, false, both), None);
    }

    #[test]
    fn per_channel_shorts_and_delivery_rules_override_global_defaults() {
        let enabled = HashMap::new();
        let rules = HashMap::from([
            ("UC_SYS".to_string(), ChannelRule { shorts: Some(true), in_app: Some(false), system: Some(true) }),
            ("UC_OFF".to_string(), ChannelRule { shorts: None, in_app: Some(false), system: Some(false) }),
        ]);
        let in_app_only = Delivery { in_app: true, system: false };
        assert_eq!(
            resolve_channel_policy("UC_SYS", &enabled, &rules, true, false, in_app_only),
            Some((true, Delivery { in_app: false, system: true }))
        );
        assert_eq!(resolve_channel_policy("UC_OFF", &enabled, &rules, true, true, in_app_only), None);
    }

    #[test]
    fn collaboration_merges_delivery_targets_for_same_video() {
        let make = |id: &str| PendingNotification {
            video_id: id.to_string(), title: "Collab".to_string(), channel_id: Some("UC1".to_string()),
            channel_name: "Channel".to_string(), thumbnail_url: None, published_text: None, kind: KIND_NEW_VIDEO,
        };
        let (mut pending, mut seen) = (Vec::new(), HashMap::new());
        push_unique_targeted(&mut pending, &mut seen, make("v1"), Delivery { in_app: true, system: false });
        push_unique_targeted(&mut pending, &mut seen, make("v1"), Delivery { in_app: false, system: true });
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].delivery, Delivery { in_app: true, system: true });
    }
}
