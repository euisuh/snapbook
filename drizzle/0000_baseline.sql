-- v0.1.x shape, idempotent so existing self-hosted volumes baseline without changes.
CREATE TABLE IF NOT EXISTS ingested_videos (
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  media_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error_msg TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_preset INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS tips (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT,
  media_type TEXT NOT NULL CHECK (media_type IN ('video_frame', 'screenshot')),
  media_path TEXT NOT NULL,
  thumb_path TEXT,
  video_id TEXT REFERENCES ingested_videos(id),
  frame_time_ms INTEGER,
  source_url TEXT,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('pending', 'ready', 'error')),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS tip_categories (
  tip_id TEXT NOT NULL REFERENCES tips(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (tip_id, category_id)
);
