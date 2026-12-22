import type { Episode, Show } from './catalog'
import settings from './miruro.config.json' with { type: 'json' }

export type Track = 'sub' | 'ssub' | 'dub'
export const sourceName = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const tracks = [
  { value: 'sub', label: 'Sub' },
  { value: 'ssub', label: 'Soft sub' },
  { value: 'dub', label: 'Dub' },
] as const
export const config = {
  ...settings,
  parent: settings.parent as Record<string, string>,
}
export const runtime = [...config.native, ...config.frames].filter((x) => !config.hidden.includes(x))
export type Subtitle = { language?: string; label?: string; file: string; format?: string; default?: boolean }
type Stream = {
  url?: string
  format?: string
  quality?: string
  resolution?: string
  codec?: string
  embed?: { url?: string } | string
}
type Server = {
  server?: string
  headers?: Record<string, string>
  embed?: { url?: string } | string
  streams?: Stream[]
}
type Chapter = { start: number; end: number; label: string }
type Provider = {
  provider: string
  servers?: Server[]
  subtitles?: Subtitle[]
  skipTimes?: Record<string, unknown>
  thumbnails?: string
  downloads?: unknown[]
}
type TrackData = {
  track?: Track
  type?: Track
  name?: Track
  id?: Track
  variant?: Track
  providers?: Provider[]
}
type SourceData = {
  episodeNumber?: number
  tracks?: TrackData[] | Partial<Record<Track, TrackData>>
  providerOrder?: string[]
  config?: Record<string, { visible?: boolean; variantOrder?: Track[] }>
}
export type Package = {
  mirror: string
  slug: string
  nodes: unknown[]
  channels: Map<number, unknown>
  sources: SourceData
}
export type Source = {
  name: string
  track: Track
  kind: 'HLS' | 'iframe'
  url: string
  subtitles: Subtitle[]
  chapters: Chapter[]
  referrer: string
}
export type Report = {
  mirror: string
  slug: string
  url: string
  status: number
  type: string
  elapsed: number
  evidence: string
}
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
export function decodeTable(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return value
    }
  }
  if (!Array.isArray(value) || value.length === 0) return value
  const table = value,
    cache = new Map<number, unknown>()
  function resolve(ref: unknown): unknown {
    if (typeof ref !== 'number' || !Number.isInteger(ref)) return ref
    if (ref < 0)
      return ref === -3 ? NaN : ref === -4 ? Infinity : ref === -5 ? -Infinity : ref === -6 ? -0 : undefined
    if (cache.has(ref)) return cache.get(ref)
    const item = table[ref]
    if (item === null || typeof item !== 'object') return item
    if (Array.isArray(item)) {
      if (item[0] === 'Date') return new Date(item[1])
      if (item[0] === 'Promise') return { channel: item[1] }
      if (item[0] === 'Object') return item[1]
      const out: unknown[] = []
      cache.set(ref, out)
      for (const v of item) out.push(resolve(v))
      return out
    }
    const result: Record<string, unknown> = Object.create(null)
    cache.set(ref, result)
    for (const [k, v] of Object.entries(item)) result[k] = resolve(v)
    return result
  }
  return resolve(0)
}
function parsePackets(body: string) {
  return body
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => obj(JSON.parse(line)))
}
export function parseData(body: string, mirror: string, slug: string): Package {
  const channels = new Map<number, unknown>()
  const nodes: unknown[] = []
  for (const packet of parsePackets(body)) {
    if (packet.type === 'data' && Array.isArray(packet.nodes))
      for (const n of packet.nodes) {
        if (n) nodes.push(decodeTable(obj(n).data))
      }
    if (packet.type === 'chunk') channels.set(Number(packet.id ?? packet.channel), decodeTable(packet.data))
  }
  const value = obj(channels.get(5))
  const direct = nodes.map(obj).find((n) => obj(n.sourcesData).tracks)
  return {
    mirror,
    slug,
    nodes,
    channels,
    sources: obj(value.sourcesData ?? direct?.sourcesData ?? value) as SourceData,
  }
}
const slugs = new Map<number, string>()
const cached = new Map<string, { date: number; data: Package }>()
class ListingUnavailable extends Error {}
export async function loadMiruro(
  id: number,
  ep: number,
  signal?: AbortSignal,
  force = false,
  report?: (r: Report) => void
): Promise<Package> {
  const key = `${id}:${ep}`
  const old = cached.get(key)
  if (!force && old && Date.now() - old.date < config.ttl) return old.data
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(ep) || ep < 1) throw new Error('Unavailable')
  const errors: string[] = []
  for (const mirror of config.mirrors) {
    let slug = slugs.get(id) || '_'
    for (let hop = 0; hop < 3; hop++) {
      const path = `/watch/${id}/${slug}/__data.json?ep=${ep}`
      const url = `https://${mirror}${path}`
      const start = performance.now()
      let status = 0,
        type = '',
        evidence = ''
      try {
        const timeout = AbortSignal.timeout(4300)
        const req =
          typeof window === 'undefined'
            ? url
            : `/api/relay?mirror=${mirror}&id=${id}&ep=${ep}&slug=${encodeURIComponent(slug)}`
        const res = await fetch(req, {
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          cache: 'no-store',
          redirect: 'error',
        })
        status = res.status
        type = res.headers.get('content-type') || ''
        if (!res.ok) throw new Error(`HTTP ${status}`)
        const body = await res.text()
        if (!body.trimStart().startsWith('{')) throw new Error('Non-JSON response')
        const packet = parsePackets(body)[0]
        if (packet?.type === 'redirect' && typeof packet.location === 'string') {
          const redirect = new URL(packet.location, url)
          const parts = redirect.pathname.split('/')
          if (
            redirect.hostname !== mirror ||
            parts[1] !== 'watch' ||
            parts[2] !== String(id) ||
            !/^[-\w%]+$/.test(parts[3])
          )
            throw new Error('Invalid redirect')
          evidence = 'SvelteKit redirect'
          slug = parts[3]
          slugs.set(id, slug)
          continue
        }
        const denied = Array.isArray(packet?.nodes) && packet.nodes.find((n) => obj(n).type === 'error')
        if (denied) {
          status = Number(obj(denied).status) || 404
          evidence = String(obj(obj(denied).error).reason || 'Unavailable')
          throw new ListingUnavailable('Unavailable')
        }
        const data = parseData(body, mirror, slug)
        if (!data.nodes.length && !data.channels.size) throw new Error('No data')
        evidence = `${data.nodes.length} nodes; channels ${[...data.channels.keys()].join(',')}`
        if (data.sources.episodeNumber && Number(data.sources.episodeNumber) !== ep)
          throw new Error('Episode mismatch')
        if (!data.sources.tracks && data.channels.size === 0) throw new Error('No tracks')
        if (cached.size > 25) cached.clear()
        cached.set(key, { date: Date.now(), data })
        return data
      } catch (e) {
        if (signal?.aborted || e instanceof ListingUnavailable) throw e
        evidence = e instanceof Error ? e.message : 'Unavailable'
        errors.push(evidence)
        break
      } finally {
        report?.({ mirror, slug, url, status, type, elapsed: Math.round(performance.now() - start), evidence })
      }
    }
  }
  throw new Error(errors.some((s) => s.includes('403')) ? 'HTTP 403' : 'Unavailable')
}
function safeUrl(input?: string) {
  try {
    const u = new URL(input || '')
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''
  } catch {
    return ''
  }
}
function embed(value: Server['embed']) {
  return safeUrl(typeof value === 'string' ? value : value?.url)
}
function chapters(p: Provider) {
  const out: Chapter[] = []
  for (const [label, value] of Object.entries(p.skipTimes || {})) {
    const o = obj(value)
    const a = Array.isArray(value) ? value : [o.start ?? o.startTime, o.end ?? o.endTime]
    const start = Number(a[0]),
      end = Number(a[1])
    if (start >= 0 && end > start) out.push({ start, end, label })
  }
  return out.sort((a, b) => a.start - b.start)
}
export function providers(data: SourceData, track: Track) {
  const tracksList: TrackData[] = Array.isArray(data.tracks)
    ? data.tracks
    : Object.entries(data.tracks || {}).map(([type, v]) => ({ ...v, type: type as Track }))
  const ordered = [...new Set([...(data.providerOrder || []), ...runtime].map((s) => s.toLowerCase()))].filter(
    (s) => runtime.includes(s) && data.config?.[s]?.visible !== false
  )
  const out: Source[] = []
  for (const name of ordered) {
    const parent = config.parent[name] || name
    const isFrame = config.frames.includes(name)
    const order = data.config?.[name]?.variantOrder || data.config?.[parent]?.variantOrder || []
    const variants =
      track === 'dub'
        ? ['dub']
        : [
            ...new Set([
              ...(track === 'ssub' ? ['ssub'] : []),
              ...order.filter((t) => t === 'sub' || t === 'ssub'),
              'sub',
              'ssub',
            ]),
          ]
    for (const v of variants) {
      const a = tracksList.find((t) => (t.track || t.type || t.id || t.name || t.variant) === v)
      const p =
        a?.providers?.find((p) => p.provider?.toLowerCase() === name) ||
        a?.providers?.find((p) => p.provider?.toLowerCase() === parent)
      if (!p) continue
      for (const server of p.servers || []) {
        const streams = server.streams || []
        const url = isFrame
          ? embed(server.embed) || embed(streams.find((s) => s.embed)?.embed)
          : safeUrl((streams.find((s) => /hls|m3u8/i.test(`${s.format} ${s.url}`)) || streams[0])?.url)
        if (!url) continue
        if (isFrame) {
          const { hostname } = new URL(url)
          if (hostname !== config.frameHost && !hostname.endsWith(`.${config.frameHost}`)) continue
        }
        out.push({
          name,
          track: v as Track,
          kind: isFrame ? 'iframe' : 'HLS',
          url,
          subtitles: (p.subtitles || []).filter((s) => safeUrl(s.file)),
          referrer: safeUrl(server.headers?.Referer || server.headers?.referer),
          chapters: chapters(p),
        })
        break
      }
      if (out.some((x) => x.name === name)) break
    }
  }
  return out
}
export function miruroMedia(data: Package, id: number): Show | undefined {
  for (const item of data.nodes) {
    const root = obj(item)
    for (const s of [root.media, root.anime, root.anilist, root]) {
      const a = obj(s)
      if (Number(a.id) === id && obj(a.title).romaji && a.type !== 'MANGA' && !a.isAdult)
        return { ...a, id, type: 'ANIME' } as Show
    }
  }
}
export function miruroEpisodes(data?: Package): Episode[] {
  const ch = data?.channels.get(4)
  const rows = obj(ch).episodes || ch
  if (!Array.isArray(rows)) return []
  return rows.map((o, i) => {
    const e = obj(o)
    return {
      number: Number(e.episodeNumber || e.number || i + 1),
      title: typeof e.title === 'string' ? e.title : undefined,
      thumbnail: safeUrl(String(e.thumbnail || e.image || '')),
      description: typeof e.description === 'string' ? e.description : undefined,
      date: Number(e.airingAt) || undefined,
      duration: Number(e.duration) || undefined,
    }
  })
}
export function shard(romaji: string, episode: number) {
  let hash = 0x811c9dc5
  for (const b of new TextEncoder().encode(`${romaji}|${episode}`)) hash = Math.imul(hash ^ b, 0x01000193) >>> 0
  return config.bases.length < 2 ? config.bases[0] : config.bases[hash % 2]
}
// Miruro's public URL field serialization. No credentials, cookies or origin substitution.
function field(str: string) {
  const mask = [0xa5, 0x4d, 0x38, 0x9c, 0x18, 0x52, 0x7d, 0x9f, 0xd3, 0xe7, 0xf0, 0x64, 0x3e, 0x27, 0xed, 0xbe]
  const bytes = new TextEncoder().encode(str)
  let out = ''
  bytes.forEach((b, i) => (out += String.fromCharCode(b ^ mask[i % mask.length])))
  return btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function mediaUrl(source: Source, romaji: string, episode: number, subtitle?: string) {
  if (source.kind === 'iframe' && !subtitle) return source.url
  const link = new URL(subtitle || source.url)
  if (config.bases.some((b) => link.href.startsWith(b))) return link.href
  if (source.name === 'bee' && !subtitle && !link.searchParams.has('token'))
    link.searchParams.set('skip', '8sG45')
  const ref = source.referrer ? `~${field(source.referrer)}~anon` : ''
  return `${shard(romaji, episode)}${field(link.href)}${ref}/${subtitle ? 'sub.vtt' : 'pl.m3u8'}`
}
export function relayUrl(src: string) {
  const u = new URL(src)
  if (!config.bases.includes(u.origin + '/') && u.hostname !== config.segmentHost) return src
  return `/api/relay?media=${encodeURIComponent(src)}`
}
export function toVtt(raw: string) {
  const body = raw
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/\r\n?/g, '\n')
  return /^WEBVTT/.test(body) ? body : `WEBVTT\n\n${body.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}\n`
}
