# Snapbook — Design Spec
_Originally written 2026-04-23. Stale as of v0.2.0 (theme follows the OS; routes and admin pages have grown): see README.md for current behavior._

## Problem

Photography tips ("꿀팁") are scattered across Instagram posts and Reels. No quick way to pull up a visual reference when explaining a technique to family. Text descriptions don't substitute for seeing the actual technique.

## Solution

Self-hosted web service for saving and organizing photo-taking tips with their visual references. Paste an Instagram URL or upload a screenshot, add a title and category, get a clean browsable gallery.

---

## Stack

| Layer | Choice | Reason |
|---|---|---|
| Framework | Next.js 16 App Router | Full-stack, single codebase |
| ORM | Drizzle + better-sqlite3 | Lightweight, SQLite-native |
| Styling | Tailwind CSS + shadcn/ui | Fast UI, consistent components |
| Media download | yt-dlp | Battle-tested Instagram/Reels downloader |
| Frame extraction | ffmpeg | Scene detection + frame export |
| Image processing | sharp | Thumbnail generation for screenshots |
| Auth | bcrypt + JWT (jose) | Stateless, no user table needed |
| Deployment | Docker app and egress proxy | Simple self-host on NAS/home server |

---

## Architecture

Next.js serves the gallery and admin API. The public pages read SQLite directly. yt-dlp and ffmpeg run as bounded child processes. Compose stores SQLite and media on a volume at `/data`. An HTTP relay publishes the web port on host loopback and sets the login IP from the socket while the app stays on an internal bridge. Ingest reaches allowed video hosts through the HTTPS CONNECT proxy.

### Route Map

```
/                         gallery (public)
/tips/[id]                tip detail (public)
/feed.xml                 recent published tips (public RSS)
/admin                    add tip form (auth required)
/admin/review/[videoId]   frame review after video ingest (auth required)
/admin/login              login page
/api/tips                 GET paginated list, POST create
/api/media/[...path]      GET and HEAD for published or admin media
/api/tips/[id]            GET, PATCH, DELETE
/api/ingest               GET history, POST URL (admin)
/api/ingest/[id]          GET status poll (admin)
/api/ingest/[id]/capture  POST timestamp → extract single frame
/api/upload               POST multipart file upload
/api/auth                 POST login, DELETE logout
```

---

## Data Model

### `ingested_videos`
Holds raw downloaded videos before tips are extracted from them.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | cuid |
| source_url | TEXT | Original HTTPS video URL |
| media_path | TEXT | `/data/media/<id>.mp4` |
| status | TEXT | `pending` \| `processing` \| `ready` \| `error` |
| error_msg | TEXT | nullable |
| created_at | INTEGER | Unix ms |

### `tips`
One row per saved tip. Can be a standalone screenshot/upload or a frame extracted from an ingested video.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | cuid |
| title | TEXT | Required |
| notes | TEXT | Optional freetext |
| media_type | TEXT | `video_frame` \| `screenshot` |
| media_path | TEXT | `/data/media/<id>.<ext>` or `/data/frames/<videoId>/<frameId>.jpg` |
| thumb_path | TEXT | `/data/thumbs/<id>.jpg` |
| video_id | TEXT FK | → `ingested_videos.id`, nullable |
| frame_time_ms | INTEGER | Timestamp in source video, nullable |
| source_url | TEXT | Canonical public source link, nullable |
| status | TEXT | `pending` \| `ready` \| `error` |
| created_at | INTEGER | Unix ms |

### `categories`

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | cuid |
| name | TEXT UNIQUE | |
| is_preset | INTEGER | 1 = built-in, 0 = user-created |

Preset categories: Lighting, Composition, Exposure, Color, Focus, Editing, Equipment, Other.

### `tip_categories`
Join table (many-to-many).

| Column | Type |
|---|---|
| tip_id | TEXT FK |
| category_id | TEXT FK |

### File Layout in Container
```
/data/
  db.sqlite
  media/        ← downloaded videos + uploaded screenshots
  frames/       ← extracted video frames (organized by video_id)
  thumbs/       ← JPEG thumbnails for all tips
```

---

## Key Flows

### Add a tip from a video

1. Admin submits a supported HTTPS source URL. The bookmarklet and Chrome clipper can also
   prefill the source and current playback time.
2. The API reserves the single ingest slot and returns a video ID. yt-dlp
   downloads through the restricted CONNECT proxy. ffmpeg extracts up to 100
   scene frames and records each frame's timestamp.
3. The review screen polls for completion and offers manual capture even if
   scene detection finds no frames. A saved frame keeps its nested media
   reference, source URL and timestamp. Public links strip private playlist and
   tracking parameters.
4. Process errors mark the job `error`. SQLite initialization marks interrupted
   jobs failed so they can be retried by submitting the source again.

### Add a tip from an upload

The upload API validates supported content and writes files using server-selected
extensions. It applies camera orientation before re-encoding images and creates
thumbnails from the resulting pixels.
Before deleting an ingest, the API checks for saved tips that refer to the video or its files.
Deleting a tip commits the row deletion before reclaiming files with no remaining references.

Creating or editing a tip and updating its category links run within one SQLite
transaction.

### Browse gallery (`/`)
- Loads 24 published tips per page in descending creation order, with category
  and text filters applied before category links are joined.
- Category, search and page are shareable URL parameters.
- Uniform card grid (4:3 thumbnail, title below, category label)

### Auth
- `ADMIN_PASSWORD` env var bcrypt-hashed lazily, stored in module scope
- POST `/api/auth` validates password → sets `HttpOnly; Secure; SameSite=Strict` JWT cookie (24h)
- Admin pages and protected handlers verify JWTs in the handler. The proxy provides an early guard. The media route looks for a ready tip before making an asset public.
- No user table; stateless

---

## UI Design

- **Theme:** Light (white/light gray backgrounds, black text, subtle borders)
- **Gallery:** Uniform card grid, 4:3 aspect ratio thumbnails, title + category below
- **Tip detail:** Full-width media (video controls or image), title, categories, notes, source URL reference
- **Admin add form:** URL input OR file dropzone (mutually exclusive), title, category multi-select (preset pills + "new" button), notes textarea
- **Review screen:** Video player + "capture frame" → frame grid with inline editing per frame

---

## Deployment

See [the Dockerfile](../Dockerfile), [Compose configuration](../docker-compose.yml)
and [environment variables](../README.md#run-locally) for current deployment
settings. URLs use `/api/media/{media,thumbs,frames}/...`. Stored references
use the same relative layout with a logical `/data/` prefix, so moving the
storage root does not require rewriting new records. The media API streams full
files or single byte ranges.

## Out of Scope (v1)

- Full-text indexing of ingested video transcripts
- Tip ordering / drag-to-reorder
- Multiple admin users
- Comments or reactions
- Mobile app
- Notifications
