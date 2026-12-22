export function mediaProcessEnv() {
  const { PATH, LANG, LC_ALL, TMPDIR, SSL_CERT_FILE, SSL_CERT_DIR, NODE_ENV } = process.env
  return { PATH, LANG, LC_ALL, TMPDIR, SSL_CERT_FILE, SSL_CERT_DIR, NODE_ENV }
}
