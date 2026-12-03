# Snapbook

Self-hosted gallery for photography tips. Paste an Instagram post or Reel URL, or upload a screenshot, then tag it with a title, notes and categories. Videos are downloaded with yt-dlp, ffmpeg pulls candidate frames by scene detection, and you pick the frames worth keeping. The gallery is public and read-only; adding, editing and deleting tips requires the admin password.

Stack: Next.js (App Router), SQLite via Drizzle and better-sqlite3, Tailwind and shadcn/ui, yt-dlp, ffmpeg, sharp. Runs as a single Docker container with all data on one volume.

## Quick start

### Docker

```bash
cp .env.example .env
# edit .env: set ADMIN_PASSWORD and JWT_SECRET (openssl rand -base64 48)
docker compose up -d --build
```

Open http://localhost:3000. The admin area is at `/admin`. `docker compose` refuses to start if `ADMIN_PASSWORD` or `JWT_SECRET` is unset.

### Local development

Requires Node 20+, plus `yt-dlp` and `ffmpeg` on `PATH` for URL ingest.

```bash
npm ci
cp .env.example .env.local
# edit .env.local: set ADMIN_PASSWORD, JWT_SECRET, and point DATABASE_URL / MEDIA_DIR / THUMBS_DIR at local paths
npm run dev
```

Other scripts: `npm test` (vitest), `npm run lint`, `npm run build`.

## Configuration

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ADMIN_PASSWORD` | yes | none | Password for the admin login. |
| `JWT_SECRET` | yes | none | HS256 key for the session cookie. At least 32 characters. |
| `DATABASE_URL` | no | `./data/db.sqlite` | SQLite file path. |
| `MEDIA_DIR` | no | `/data/media` | Downloaded videos and uploaded images. |
| `THUMBS_DIR` | no | `/data/thumbs` | Generated thumbnails. |
| `MAX_VIDEO_SIZE_MB` | no | `500` | Upper bound for yt-dlp downloads. |
| `NEXT_PUBLIC_URL` | no | `http://localhost:3000` | Public base URL, used for server-side fetches and OG tags. |

Never commit real values. `.env*` files other than `.env.example` are gitignored.

## Security notes

- **Fails closed on missing secrets.** There are no built-in fallback values. If `JWT_SECRET` is missing or shorter than 32 characters, or `ADMIN_PASSWORD` is missing, login returns HTTP 500 with an error naming the missing variable, and so does any protected route hit with a session cookie. Requests without a cookie are rejected as usual. Nothing is let through.
- **Session.** Login issues a 24-hour HS256 JWT in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` when `NODE_ENV=production`). Rotating `JWT_SECRET` logs everyone out. There is no server-side revocation before expiry.
- **Protected routes.** `/admin/*` (except `/admin/login`) and `POST`/`PATCH`/`DELETE` on `/api/tips`, `/api/ingest`, `/api/upload` and `/api/categories` require a valid cookie. Reads are public.
- **Login rate limit.** 5 login attempts per client IP per 15 minutes (a successful login resets the count), then HTTP 429 with `Retry-After`. The counter is in memory: it resets on restart and is per process, so it does not cover multiple replicas. At most 10,000 IPs are tracked; beyond that the oldest is dropped. The client IP comes from the first `X-Forwarded-For` hop (then `X-Real-IP`). Run behind a reverse proxy that overwrites these headers; exposed directly, a client can spoof them and bypass the limit.
- **Container.** The image runs as the unprivileged `node` user (uid 1000). A data volume created by an earlier root-run image may need `chown -R 1000:1000` on its contents.
- **TLS.** The app speaks plain HTTP. Put it behind a TLS-terminating proxy before exposing it beyond your LAN.
