import { createServer, request } from 'node:http'
import { pathToFileURL } from 'node:url'

function endToEndHeaders(headers) {
  const result = { ...headers }
  for (const name of [
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection',
    'te', 'trailer', 'transfer-encoding', 'upgrade',
    ...(headers.connection ?? '').toLowerCase().split(',').map((name) => name.trim()),
  ]) delete result[name]
  return result
}

export function upstreamHeaders(client) {
  const headers = endToEndHeaders(client.headers)
  headers['x-real-ip'] = client.socket.remoteAddress
  for (const name of ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-port', 'x-forwarded-proto']) {
    delete headers[name]
  }
  return headers
}

function createRelay(hostname, port) {
  return createServer((client, response) => {
    const upstream = request({
      hostname, port, method: client.method, path: client.url, headers: upstreamHeaders(client),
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
