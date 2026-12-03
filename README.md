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

`docker compose` refuses to start if `ADMIN_PASSWORD` or `JWT_SECRET` is unset.
Generate a secret with `openssl rand -base64 48`. The auth cookie is marked
`Secure` in production, so use HTTPS or `localhost`.

## Run locally

Requires Node 20+, plus `ffmpeg` and `yt-dlp` on `PATH` for video ingest.

```bash
npm ci
cp .env.example .env.local   # set ADMIN_PASSWORD, JWT_SECRET and local paths
npm run dev
```

Set `DATABASE_URL` and `MEDIA_DIR` to writable local paths (for example
`./data/db.sqlite` and `./data/media`) when not using Docker.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ADMIN_PASSWORD` | yes | none | Password for the admin login. |
| `JWT_SECRET` | yes | none | HS256 key for the session cookie. At least 32 characters. |
| `DATABASE_URL` | no | `./data/db.sqlite` | SQLite file path. |
| `MEDIA_DIR` | no | `/data/media` | Downloaded videos and uploaded images. |
| `THUMBS_DIR` | no | `/data/thumbs` | Generated thumbnails. |
| `MAX_VIDEO_SIZE_MB` | no | `500` | Upper bound for yt-dlp downloads. |
| `NEXT_PUBLIC_URL` | no | `http://localhost:3000` | Public base URL, used for server-side fetches and OG tags. |


## Test

```bash
npm test          # vitest: API routes, auth, schema, media helpers
npm run typecheck
npm run build
```

`npm run lint` currently reports existing errors (mostly `no-explicit-any` in
tests and two set-state-in-effect warnings) and is not part of CI.

## Security notes

- **Fails closed on missing secrets.** There are no built-in fallback values. If `JWT_SECRET` is missing or shorter than 32 characters, or `ADMIN_PASSWORD` is missing, login returns HTTP 500 with an error naming the missing variable, and so does any protected route hit with a session cookie. Requests without a cookie are rejected as usual. Nothing is let through.
- **Session.** Login issues a 24-hour HS256 JWT in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` when `NODE_ENV=production`). Rotating `JWT_SECRET` logs everyone out. There is no server-side revocation before expiry.
- **Protected routes.** `/admin/*` (except `/admin/login`) and `POST`/`PATCH`/`DELETE` on `/api/tips`, `/api/ingest`, `/api/upload` and `/api/categories` require a valid cookie. Reads are public.
- **Login rate limit.** 5 login attempts per client IP per 15 minutes (a successful login resets the count), then HTTP 429 with `Retry-After`. The counter is in memory: it resets on restart and is per process, so it does not cover multiple replicas. At most 10,000 IPs are tracked; beyond that the oldest is dropped. The client IP comes from the first `X-Forwarded-For` hop (then `X-Real-IP`). Run behind a reverse proxy that overwrites these headers; exposed directly, a client can spoof them and bypass the limit.
- **Container.** The image runs as the unprivileged `node` user (uid 1000). A data volume created by an earlier root-run image may need `chown -R 1000:1000` on its contents.
- **TLS.** The app speaks plain HTTP. Put it behind a TLS-terminating proxy before exposing it beyond your LAN.

## Limitations

- One admin password, no user accounts.
- Video ingest depends on yt-dlp being able to fetch the URL; sites that require
  a login or change their format can fail until yt-dlp is updated.
- No screenshots yet: the gallery is empty until you add tips.
