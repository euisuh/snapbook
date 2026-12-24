# Snapbook

Self-hosted gallery for photography tips. Save screenshots or video frames with
notes, categories and source timestamps. Search the gallery to pull up a visual
reference while explaining a technique.

<p>
  <img src="docs/img/demo/lighthouse.jpg" width="31%" alt="Off-center lighthouse illustrating the rule of thirds">
  <img src="docs/img/demo/dunes.jpg" width="31%" alt="Side light revealing texture in dunes">
  <img src="docs/img/demo/jetty.jpg" width="31%" alt="A pier's edges forming leading lines">
</p>

[Browse the nine sample images](docs/img/demo/) or seed a local demo with
`npm run demo:seed -- ./demo-data`, then run `DATA_DIR=./demo-data npm run dev`.
The seed requires a new directory and uses generated sample photography.

## Run with Docker

```bash
curl -O https://raw.githubusercontent.com/euisuh/snapbook/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/euisuh/snapbook/main/.env.example
# set ADMIN_PASSWORD and JWT_SECRET in .env
docker compose up -d
```

This pulls the published GHCR images. To build from source instead, clone the repo and run
`docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build`.

Open http://localhost:3000 and sign in at `/admin/login`. SQLite, uploads,
frames and thumbnails persist in the `snapbook_data` volume at `/data`.
A small HTTP relay publishes the app on loopback. The app stays on an internal
network and uses a separate proxy container for video downloads. Use HTTPS if you expose the app through a reverse proxy.

Set `SNAPBOOK_TAG` to pin both images to a specific release. The tag workflow
builds amd64 and arm64 images and publishes a GitHub Release with the extension zip.

## Run locally

Install Node 24 LTS and run `npm ci`. Copy `.env.example` to `.env.local`, set
the admin credentials and remove the container-specific path overrides if present.
Run `npm run dev`. The local default stores everything in `./data`.
Uploads accept files up to 100 MiB. The multipart body is buffered in memory
while it is parsed, so budget about 100 MiB of RAM per concurrent upload. Video
uploads are remuxed without metadata, which removes GPS location, device model
and creation time. Images are re-encoded, which removes EXIF.

| Variable | Default | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | required | Admin login password. |
| `JWT_SECRET` | required | Session signing key, at least 32 characters. Generate one with `openssl rand -base64 48`. |
| `DATA_DIR` | `./data` locally, `/data` in Docker | Root for SQLite, media, frames and thumbnails. |
| `DATABASE_URL` | `<DATA_DIR>/db.sqlite` | Optional SQLite file override. |
| `MEDIA_DIR`, `THUMBS_DIR` | `<DATA_DIR>/media`, `<DATA_DIR>/thumbs` | Existing deployments can keep these directory overrides. |
| `INGEST_PROXY` | Set by Compose | Restricted HTTPS CONNECT proxy. Local video ingest also needs yt-dlp and ffmpeg on `PATH`. |
| `MAX_VIDEO_SIZE_MB` | `500` | Download limit in MB, integer from 1 to 500. |
| `SITE_URL` | `http://localhost:3000` | Public origin for RSS and Open Graph links. Set at runtime and recreate the container to apply changes. |
| `DEMO_MODE` | unset | Set to `1` to reject every non-GET API request (except login) with 403, for a public read-only demo. |
| `TRUST_PROXY` | `0` locally, `1` in Compose | Set to `1` only when all requests arrive through a trusted proxy that overwrites `X-Real-IP`. |
| `TRUSTED_FORWARDERS` | empty | Compose relay only. Comma-separated IPs or CIDRs of your reverse proxy as the relay sees it, for example `172.16.0.0/12`. For those peers the relay uses the rightmost `X-Forwarded-For` entry as the client IP, so each visitor gets their own login bucket. |

For a local video install, use a proxy with the policy in
[docker/squid.conf](docker/squid.conf) and restrict direct downloader egress.
JPEG, PNG and WebP screenshot uploads work without video tooling.

## Clip a moment

1. Sign in to Snapbook. Under **From Video URL**, choose **Copy clip bookmarklet**.
2. Create a browser bookmark named **Clip to Snapbook** and paste the copied code
   into its URL field.
3. While watching YouTube, Instagram or TikTok, click the bookmark. Snapbook
   opens with the source URL filled in. Choose **Queue Video** to process it.
4. In review, the player starts near the saved position. Choose **Capture
   current frame**, then **Save as Tip**. YouTube source links include the time.

If sign-in is required, Snapbook opens the clip and saved timestamp after
login. Some browsers restrict bookmarklets or clipboard access outside HTTPS
and localhost.

### Phone share sheet

Open Snapbook in Chrome on Android and choose **Install app**. Sharing a video
link from Instagram, TikTok or YouTube to Snapbook then opens `/admin` with the
link filled in. Needs HTTPS. Not available on iOS Safari.

### Chrome extension

In `chrome://extensions`, enable **Developer mode** and use **Load unpacked**
to select the [extension](extension/) directory. Open the extension on a
supported video page, enter your Snapbook address, and choose **Clip current
moment**. The clipper reads the active tab when invoked and stores the address
locally. Finish reviewing and saving the frame in Snapbook.

## Manage and share tips

- In **Recent Tips**, choose **Edit** to change a saved title, notes or categories.
- In **Ingest History**, choose **Delete** to remove a download and its frames.
  Delete its referencing tips first. Deleting a tip also removes its unshared
  assets. Failed jobs clean up their partial downloads and frames, and so do jobs interrupted by a restart (cleaned at next startup).
- On a tip page, the **Composition guide** menu overlays rule-of-thirds, golden-ratio,
  diagonal or center lines on an image. Video tips have no guide.
- Share a gallery search by copying its URL. It keeps your category, search
  text and page.
- Add `/feed.xml` to an RSS reader, or select a gallery category and use its
  subscription link. Each feed lists up to 50 recent published tips. Set
  `SITE_URL` to the public origin for links in the feed. The public JSON
  feed is `/api/tips?category=<id>&q=<search>&page=1`. It returns up to 24 tips
  per page and sends a `Link` header when another page is available. Category
  IDs are listed in `/api/categories`.
  Admins can rename (`PATCH`) or delete (`DELETE`) a custom category at
  `/api/categories/<id>`; presets can be renamed but not deleted.
  The same actions are in the **Categories** section of the admin page. A renamed
  preset stays renamed across restarts.

## Back up and restore

```bash
DATA_DIR=./data npm run backup -- export snapbook-backup.tar.gz
npm run backup -- restore snapbook-backup.tar.gz ./restored   # target must be new or empty
DATA_DIR=./restored npm run dev
```

The archive holds a consistent SQLite snapshot (taken while the app runs), media,
thumbnails, captured frames and a manifest. Restore checks the archive paths and
the database integrity, and refuses symlinks, hardlinks and special files. With Docker Compose, the image ships a compiled copy:

```bash
docker compose exec snapbook node backup.mjs export /data/backup.tar.gz
docker compose cp snapbook:/data/backup.tar.gz .
```

Restore into a new, empty volume or directory with `node backup.mjs restore <archive> <new-directory>`.
A failed restore leaves the target untouched. Newer migrations apply on the next start.

## Verify

```bash
npm test
npm run lint -- --max-warnings 0
npm run typecheck
npm run build
```

The tests cover session guards, uploads, frame publication, Range responses,
category rollback, bookmarklet sign-in continuation, tip editing, shared-file
cleanup, orphan sweeping, migrations from a v0.1.0 database, relay IP handling, ingest
pipeline stages (mocked yt-dlp and ffmpeg), backup round trips and RSS.

## Deployment notes

- Gallery and published tip assets are public. Admin pages, mutations, ingest
  history and unpublished assets require a valid session.
- Login throttles five failed attempts per 15 minutes per client IP, in memory.
  The Compose relay overwrites `X-Real-IP` with the connecting socket address.
  Behind Docker port mapping or an HTTPS reverse proxy that address is the
  proxy, so every visitor shares one bucket and anyone can lock the admin out.
  Set `TRUSTED_FORWARDERS` to the proxy's address range (check with
  `docker compose logs web` or `docker network inspect`) and make the proxy
  append the real client to `X-Forwarded-For`. Local installs without a
  trusted proxy use one bucket. Production cookies are `Secure`.
- The schema is versioned with Drizzle migrations in `drizzle/`, applied at
  startup. v0.1.x volumes upgrade in place. Upgrading merges categories whose
  names differed only by case. Back up first (see below).
- Sessions are bound to `JWT_SECRET` and `ADMIN_PASSWORD`: changing either signs
  everyone out. Logout also bumps a stored session epoch, which invalidates every
  issued token (single admin, so logout signs out all devices).
- YouTube downloads prefer up to 1080p (video and audio merged locally by ffmpeg)
  and fall back to progressive formats. A standalone build (`.next/standalone`)
  does not include `drizzle/`; copy it next to `server.js` or set `MIGRATIONS_DIR`.
- Published images and thumbnails are sent with `Cache-Control: public,
  max-age=31536000, immutable`; unpublished files are never cached. Uploads that
  never become a tip are deleted after 24 hours, checked at startup and every 6 hours.
- Run one app instance per database. One ingest job runs at a time. Interrupted
  jobs are marked failed on startup and can be submitted again.
- Ingest accepts supported HTTPS hosts and progressive HTTPS video formats.
  Sites may require a login or change how they serve video.
- The container runs as UID 1000. Existing volumes must be writable by that
  user. For code and storage details, see [the design spec](docs/design.md).
