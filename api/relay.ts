import type { IncomingMessage, ServerResponse } from 'node:http'
import config from '../src/lib/miruro.config.json' with { type: 'json' }

const mirrors = new Set(config.mirrors)
const hosts = new Set([...config.bases.map((base) => new URL(base).host), config.segmentHost])
function mediaUrl(value: string) {
  const u = new URL(value)
  if (
    u.protocol !== 'https:' ||
    !hosts.has(u.host) ||
    u.username ||
    u.password ||
    u.hash ||
    u.search ||
    !/^\/[\w~/-]+\/(?:pl\.m3u8|sub\.vtt|seg\.jpg)$/.test(u.pathname)
  )
    throw Error()
  return u
}
function localize(s: string, base: string) {
  try {
    const target = mediaUrl(new URL(s, base).href)
    return `/api/relay?media=${encodeURIComponent(target.href)}`
  } catch {
    return s
  }
}
export default async function relay(req: IncomingMessage, res: ServerResponse) {
  const stop = (code: number) => {
    res.statusCode = code
    res.end()
  }
  if (req.method !== 'GET') return stop(405)
  const params = new URL(req.url || '', 'http://localhost').searchParams
  const media = params.get('media')
  let link: string
  if (media) {
    try {
      link = mediaUrl(media).href
    } catch {
      return stop(400)
    }
  } else {
    const host = params.get('mirror') || '',
      id = params.get('id') || '',
      ep = params.get('ep') || '',
      slug = params.get('slug') || '_'
    if (
      !mirrors.has(host) ||
      !/^\d{1,10}$/.test(id) ||
      !/^\d{1,5}$/.test(ep) ||
      !/^[-\w%]{1,220}$/.test(slug) ||
      /%2f|%5c|%2e/i.test(slug)
    )
      return stop(400)
    link = `https://${host}/watch/${id}/${slug}/__data.json?ep=${ep}`
  }
  try {
    const upstream = await fetch(link, {
      signal: AbortSignal.timeout(media ? 9500 : 4100),
      redirect: 'manual',
      headers: { accept: media ? '*/*' : 'application/json, application/x-ndjson' },
    })
    if (!upstream.ok) return stop(upstream.status >= 400 ? upstream.status : 502)
    const type = upstream.headers.get('content-type') || ''
    if (/html/i.test(type)) return stop(502)
    const bytes = await upstream.arrayBuffer()
    if (bytes.byteLength > 8_000_000) return stop(413)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, no-store')
    if (media && link.endsWith('/seg.jpg')) {
      res.setHeader('Content-Type', 'application/octet-stream')
      return res.end(Buffer.from(bytes))
    }
    let body = new TextDecoder().decode(bytes)
    if (!media) {
      if (!body.trimStart().startsWith('{')) return stop(502)
      res.setHeader('Content-Type', 'application/x-ndjson')
    } else if (link.endsWith('/pl.m3u8')) {
      if (!body.trim().startsWith('#EXTM3U')) return stop(502)
      body = body
        .split(/\r?\n/)
        .map((l) =>
          l && !l.startsWith('#')
            ? localize(l, link)
            : l.replace(/URI="([^"]+)"/g, (_, v) => `URI="${localize(v, link)}"`)
        )
        .join('\n')
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl')
    } else res.setHeader('Content-Type', 'text/vtt')
    res.end(body)
  } catch {
    stop(502)
  }
}
