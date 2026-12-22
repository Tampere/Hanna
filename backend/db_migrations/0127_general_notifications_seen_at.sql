-- Per-user timestamp of when the user last opened the general notifications view.
-- Same type as app.general_notification.created_at so they compare directly.
ALTER TABLE app.user ADD COLUMN general_notifications_seen_at TIMESTAMP;

-- Keep the current behaviour for existing users: only notifications from the last
-- three days are shown as new until they open the notifications view.
UPDATE app.user SET general_notifications_seen_at = now() - INTERVAL '3 day';
