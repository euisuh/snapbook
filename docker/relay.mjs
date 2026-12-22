import { createConnection, createServer } from 'node:net'

createServer((client) => {
  const upstream = createConnection(3000, 'snapbook')
  client.on('error', () => upstream.destroy())
  upstream.on('error', () => client.destroy())
  client.on('close', () => upstream.destroy())
  upstream.on('close', () => client.destroy())
  client.pipe(upstream).pipe(client)
}).listen(3000, '0.0.0.0')
