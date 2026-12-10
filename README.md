# Snapbook

Self-hosted gallery for photography tips. Upload a screenshot, or paste a video
URL and pick frames from it, tag each tip with categories, and browse them later
as a searchable grid. Built to pull up a visual reference quickly when
explaining a technique to someone else.

The gallery and tip pages are public. Adding, editing and deleting tips needs
the admin password.

## Stack

Next.js (App Router), TypeScript, Tailwind CSS with shadcn/ui, SQLite via
Drizzle and better-sqlite3, sharp for thumbnails, yt-dlp and ffmpeg for video
download and frame extraction. Auth is a single admin password checked with
bcrypt, issued as a JWT in an HttpOnly cookie. See
[the design spec](docs/superpowers/specs/2026-04-23-snapbook-design.md) for the
data model and flows (the spec was written for Next.js 15 and the app now runs
on Next.js 16).

## Run with Docker

```bash
cp .env.example .env     # set ADMIN_PASSWORD and JWT_SECRET
docker compose up --build
```

Open http://localhost:3000 and sign in at `/admin/login`. The database, media
and thumbnails live in the `snapbook_data` volume mounted at `/data`.

`docker-compose.yml` falls back to placeholder values for `ADMIN_PASSWORD`
(`changeme`) and `JWT_SECRET` when they are unset. Always set both before
exposing the app. The auth cookie is marked `Secure` in production, so use HTTPS
or `localhost`.

## Run locally

Requires Node 20+, plus `ffmpeg` and `yt-dlp` on `PATH` for video ingest.

```bash
npm ci
cp .env.example .env.local   # adjust paths; defaults point at /data
npm run dev
```

Set `DATABASE_URL` and `MEDIA_DIR` to writable local paths (for example
`./data/db.sqlite` and `./data/media`) when not using Docker.

| Variable | Purpose |
|----------|---------|
| `ADMIN_PASSWORD` | Admin login password |
| `JWT_SECRET` | Signing key for the auth cookie |
| `DATABASE_URL` | SQLite file path (default `./data/db.sqlite`) |
| `MEDIA_DIR` | Uploaded and downloaded media |
| `THUMBS_DIR` | Generated thumbnails |
| `MAX_VIDEO_SIZE_MB` | Upload/download size cap |

## Test

```bash
npm test          # vitest: API routes, auth, schema, media helpers
npm run typecheck
npm run build
```

`npm run lint` currently reports existing errors (mostly `no-explicit-any` in
tests and two set-state-in-effect warnings) and is not part of CI.

## Limitations

- One admin password, no user accounts.
- Video ingest depends on yt-dlp being able to fetch the URL; sites that require
  a login or change their format can fail until yt-dlp is updated.
- No screenshots yet: the gallery is empty until you add tips.
