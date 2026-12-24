# Changelog

## Unreleased
- Search caps queries at 200 characters and 8 terms (long queries returned a 500).
- Failed manual frame captures delete the empty frame file.
- `/api/upload` is now checked by the auth proxy as well as the route.
- Backup export tolerates files removed mid-archive; login logs a warning when all clients share one rate-limit bucket.
- `docker-compose.yml` pulls GHCR images; `docker-compose.dev.yml` builds from source.
- Tag releases publish a GitHub Release with `extension.zip`.
- Android/iOS share sheet: installable manifest with a share target that opens `/admin` with the shared link.
- Removed unused template SVGs and the half-applied dark login style.
