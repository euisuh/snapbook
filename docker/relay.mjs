import { createServer, request } from 'node:http'
import { BlockList, isIP } from 'node:net'
import { pathToFileURL } from 'node:url'

// TRUSTED_FORWARDERS: comma-separated IPs/CIDRs of reverse proxies whose X-Forwarded-For we believe.
export function parseForwarders(value = process.env.TRUSTED_FORWARDERS ?? '') {
  const list = new BlockList()
  for (const entry of value.split(',').map((item) => item.trim()).filter(Boolean)) {
    const [address, prefix] = entry.split('/')
    const family = isIP(address)
    if (!family) throw new Error(`Invalid TRUSTED_FORWARDERS entry: ${entry}`)
    const type = family === 4 ? 'ipv4' : 'ipv6'
    if (prefix === undefined) list.addAddress(address, type)
    else if (/^\d+$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128)) list.addSubnet(address, Number(prefix), type)
    else throw new Error(`Invalid TRUSTED_FORWARDERS entry: ${entry}`)
  }
  return list
}

const unmapped = (address = '') => address.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '')

let warned = false
function clientAddress(client, forwarders) {
  const peer = unmapped(client.socket.remoteAddress)
  const family = isIP(peer)
  if (family && forwarders.check(peer, family === 4 ? 'ipv4' : 'ipv6')) {
    // The rightmost entry is the one our trusted proxy appended; anything left of it is client-supplied.
    const last = unmapped(String(client.headers['x-forwarded-for'] ?? '').split(',').pop().trim())
    if (isIP(last)) return last
  }
  if (client.headers['x-forwarded-for'] && !warned) {
    warned = true
    console.warn(`relay: X-Forwarded-For from untrusted peer ${peer}; all visitors share one login bucket. Set TRUSTED_FORWARDERS to your reverse proxy's IP/CIDR.`)
  }
  return client.socket.remoteAddress
}

function endToEndHeaders(headers) {
  const result = { ...headers }
  for (const name of [
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection',
    'te', 'trailer', 'transfer-encoding', 'upgrade',
    ...(headers.connection ?? '').toLowerCase().split(',').map((name) => name.trim()),
  ]) delete result[name]
  return result
}

export function upstreamHeaders(client, forwarders = defaultForwarders()) {
  const headers = endToEndHeaders(client.headers)
  headers['x-real-ip'] = clientAddress(client, forwarders)
  for (const name of ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-port', 'x-forwarded-proto']) {
    delete headers[name]
  }
  return headers
}

let cached
function defaultForwarders() {
  return cached ??= parseForwarders()
}

function createRelay(hostname, port) {
  const forwarders = defaultForwarders()
  return createServer((client, response) => {
    const upstream = request({
      hostname, port, method: client.method, path: client.url, headers: upstreamHeaders(client, forwarders),
    }, (incoming) => {
      response.writeHead(incoming.statusCode, endToEndHeaders(incoming.headers))
      incoming.on('error', () => response.destroy())
      incoming.pipe(response)
    })
    upstream.on('error', () => {
      if (response.headersSent) response.destroy()
      else response.writeHead(502).end()
    })
    client.on('error', () => upstream.destroy())
    response.on('close', () => upstream.destroy())
    client.pipe(upstream)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createRelay('snapbook', 3000).listen(3000, '0.0.0.0')
}
