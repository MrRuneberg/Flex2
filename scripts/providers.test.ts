import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeTable,
  loadMiruro,
  parseData,
  providers,
  mediaUrl,
  miruroEpisodes,
  toVtt,
  runtime,
} from '../src/lib/miruro.ts'
import relay from '../api/relay.ts'

// Protocol-only fixtures. These are not stream URLs used by the app.
const records = [
  { episodeNumber: 1, tracks: 2, providerOrder: 13 },
  1,
  [3, 10],
  { track: 4, providers: 5 },
  'sub',
  [6],
  { provider: 7, servers: 8, subtitles: 17 },
  'sun',
  [9],
  { streams: 14 },
  { track: 11, providers: 12 },
  'dub',
  [6],
  [7],
  [15],
  { url: 16 },
  'https://media.example/playlist.m3u8',
  [18],
  { file: 19, language: 20 },
  'https://media.example/cue.srt',
  'English',
]
const lines = [
  { type: 'data', nodes: [null, { type: 'data', data: [{ sourcesData: 1 }, ['Promise', 5]] }] },
  { type: 'chunk', id: 4, data: [{ episodes: 1 }, [2], { number: 3, title: 4 }, 1, 'Prologue'] },
  { type: 'chunk', id: 5, data: records },
]
  .map((x) => JSON.stringify(x))
  .join('\n')
test('devalue keeps shared references and root cycles', () => {
  const value = decodeTable([{ root: 0, child: 1, same: 1 }, [0, 2], 3]) as {
    root: unknown
    child: unknown[]
    same: unknown
  }
  assert.equal(value.root, value)
  assert.equal(value.child, value.same)
  assert.equal(value.child[0], value)
  assert.equal(value.child[1], 3)
})
test('NDJSON channels, provider order and tracks', () => {
  const pkg = parseData(lines, 'miruro.to', 'fixture')
  assert.equal(miruroEpisodes(pkg)[0].title, 'Prologue')
  assert.equal(pkg.sources.episodeNumber, 1)
  for (const track of ['sub', 'dub'] as const) {
    const p = providers(pkg.sources, track)[0]
    assert.equal(p.track, track)
    assert.equal(p.kind, 'HLS')
    assert.match(mediaUrl(p, 'Example', 1), /^https:\/\/s[12]\.keeply\.top\/[A-Za-z0-9_-]+\/pl\.m3u8$/)
    assert.match(mediaUrl(p, 'Example', 1, p.subtitles[0].file), /\/sub.vtt$/)
  }
  assert.deepEqual(runtime, ['sun', 'bee', 'hop', 'kiwi', 'knob', 'bun', 'cog'])
})
test('parent embed filtered to strm.cx and dub does not fall back to sub', () => {
  const server = { embed: { url: 'https://strm.cx/embed/example' } }
  const data = { tracks: [{ track: 'ssub' as const, providers: [{ provider: 'moo', servers: [server] }] }] }
  assert.deepEqual(
    providers(data, 'sub').map((x) => [x.name, x.kind]),
    [['cog', 'iframe']]
  )
  assert.equal(providers(data, 'dub').length, 0)
  server.embed.url = 'https://example.org/'
  assert.equal(providers(data, 'sub').length, 0)
})
test('SRT and VTT inputs', () => {
  const text = '1\r\n00:00:01,000 --> 00:00:04,500\r\nGood morning.'
  const vtt = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.500\nGood morning.\n'
  assert.equal(toVtt(text), vtt)
  assert.equal(toVtt(vtt), vtt.trim())
})
test('unavailable mirror, redirect and short cache', async (t) => {
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url)
    return new Response(
      urls.length === 1
        ? '<html>'
        : urls.length === 2
          ? JSON.stringify({ type: 'redirect', location: '/watch/2/test?ep=1' })
          : lines
    )
  })
  const data = await loadMiruro(2, 1)
  assert.equal(data.slug, 'test')
  assert.equal(data.mirror, 'miruro.cx')
  assert.equal(urls.at(-1), 'https://miruro.cx/watch/2/test/__data.json?ep=1')
  assert.equal(data, await loadMiruro(2, 1))
  assert.equal(urls.length, 3)
})
test('an explicit removal stops resolution', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ type: 'data', nodes: [{ type: 'error', status: 404, error: { reason: 'anime_removed' } }] })
  )
  await assert.rejects(loadMiruro(3, 1), /Unavailable/)
  assert.equal(mock.mock.callCount(), 1)
})
test('relay rejects unknown hosts, paths and methods', async () => {
  for (const [query, method, status] of [
    ['mirror=other&id=13&ep=1', 'GET', 400],
    ['mirror=miruro.tv&id=12&ep=1&slug=../../etc', 'GET', 400],
    ['media=https://other.test/a/pl.m3u8', 'GET', 400],
    ['media=https://s1.keeply.top/example/sub.vtt', 'POST', 405],
  ] as const) {
    const res = { statusCode: 0, end: () => null }
    await relay({ url: '/api/relay?' + query, method } as never, res as never)
    assert.equal(res.statusCode, status)
  }
})
test('production relay localizes playlists and their media references without credentials', async (t) => {
  const original = 'https://s1.keeply.top/example/pl.m3u8'
  const playlist = '#EXTM3U\n#EXTINF:6,\nhttps://qx-01.quavex.top/example/seg.jpg\n'
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, original)
    assert.deepEqual(options.headers, { accept: '*/*' })
    return new Response(playlist, { headers: { 'content-type': 'application/vnd.apple.mpegurl' } })
  })
  let result = ''
  const res = {
    setHeader() {},
    end(s: string) {
      result = s
    },
  }
  await relay({ url: `/api/relay?media=${encodeURIComponent(original)}`, method: 'GET' } as never, res as never)
  assert.ok(result.includes('/api/relay?media=https%3A%2F%2Fqx-01.quavex.top%2Fexample%2Fseg.jpg'))
})
