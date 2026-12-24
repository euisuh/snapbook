# Changelog

## 0.2.0
Upgrading from 0.1.x: migration `0002_settings` runs automatically at start; no manual step.

- Fixed: renaming a preset category no longer recreates the original preset on restart (presets are seeded once, tracked by `presets_seeded`).
- Fixed: session epoch is a timestamp, and restoring a backup writes a fresh one, so logged-out tokens stay invalid.
- Admin page lists categories with rename/delete (presets cannot be deleted; errors show inline) and tip rows show a thumbnail and first category.
- Title (200), notes (10,000) and category name (60) are length-limited; over-limit input returns 400.
- Categories can be renamed and deleted (`PATCH`/`DELETE /api/categories/[id]`); presets cannot be deleted, a colliding name returns 409.
- Admin tip list (`GET /api/tips?all=1`) includes tips whose media is missing, flagged "media missing", so they can be deleted.
- Logging out invalidates the session token server-side (new `settings` table, `session_epoch`). Migration `0002_settings`.
- Dark theme follows `prefers-color-scheme`.
- Search caps queries at 200 characters and 8 terms (long queries returned a 500).
- Failed manual frame captures delete the empty frame file.
- `/api/upload` is now checked by the auth proxy as well as the route.
- Backup export tolerates files removed mid-archive; login logs a warning when all clients share one rate-limit bucket.
- `docker-compose.yml` pulls GHCR images; `docker-compose.dev.yml` builds from source.
- Tag releases publish a GitHub Release with `extension.zip`.
- Android/iOS share sheet: installable manifest with a share target that opens `/admin` with the shared link.
- Removed unused template SVGs and the half-applied dark login style.

## 0.1.1
- Older tips stay editable after pagination (#16).

## 0.1.0
- Browse and search a self-hosted photography-tip gallery. Seed nine sample tips
  locally to explore the gallery.
- Clip a moment with the bookmarklet or unpacked Chrome extension, review the video in Snapbook and
  save a frame with its timestamp and source link. Clips survive sign-in.
- Share gallery searches, edit saved tips, delete unused ingests and subscribe
  to gallery categories via RSS. Configure public feed and preview links with
  the runtime `SITE_URL` setting.
- Video ingest uses constrained outbound HTTPS and sets aside interrupted jobs.
  Uploads use validated media types. Published files support streamed byte ranges.
- Use the Compose deployment for amd64 and arm64. Existing volumes keep the same
  layout. The app port now binds to loopback.
