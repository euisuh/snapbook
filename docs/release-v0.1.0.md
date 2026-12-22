# Snapbook v0.1.0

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
