import { loadMiruro, providers, mediaUrl, toVtt } from '../src/lib/miruro.ts'
const id = Number(process.argv[2] || 113415),
  ep = Number(process.argv[3] || 1),
  name = process.argv[4] || 'Jujutsu Kaisen'
const seen = new Set<string>()
let mirror = '',
  slug = '_'
const log = (props: Record<string, unknown>) =>
  console.log(
    JSON.stringify({
      mirror,
      id,
      slug,
      ep,
      track: '-',
      provider: '-',
      url: '',
      status: 0,
      type: '',
      class: 'err',
      elapsed: 0,
      evidence: '',
      ...props,
    })
  )
async function test(
  track: string,
  provider: string,
  url: string,
  kind: 'HLS' | 'iframe' | 'sub' | 'segment',
  depth = 0
): Promise<void> {
  const start = performance.now()
  let status = 0,
    type = ''
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(9500) })
    status = response.status
    type = response.headers.get('content-type') || ''
    if (!response.ok) throw Error(`HTTP ${status}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    const body = new TextDecoder().decode(bytes.slice(0, 65536))
    let evidence = ''
    if (kind === 'iframe') {
      if (/sandbox not allowed|can.t be embedded in a sandboxed frame/i.test(body)) throw Error('Sandbox blocked')
      if (!/html/i.test(type)) throw Error('No HTML')
      evidence = 'HTML only; sandbox playback not proven'
    }
    if (kind === 'HLS') {
      if (!body.trimStart().startsWith('#EXTM3U')) throw Error('Invalid manifest')
      evidence = 'EXTM3U; ' + (body.includes('#EXTINF') ? 'media' : 'master')
    }
    if (kind === 'sub') {
      if (!toVtt(body).includes('-->')) throw Error('Missing cues')
      evidence = 'Timed cues'
    }
    if (kind === 'segment') {
      if (/html|json/i.test(type) || bytes.length < 188) throw Error('Invalid segment')
      evidence = `${bytes.length} media bytes`
    }
    seen.add(kind === 'sub' ? 'subtitles' : kind)
    if (kind === 'HLS') seen.add(track)
    log({
      track,
      provider,
      url,
      status,
      type,
      class: kind === 'segment' ? 'HLS' : kind,
      elapsed: Math.round(performance.now() - start),
      evidence,
    })
    if (kind === 'HLS' && depth < 3) {
      const next = body.split(/\r?\n/).find((v) => v && !v.startsWith('#'))
      if (next) {
        const link = new URL(next, url)
        if (link.protocol === 'https:')
          await test(track, provider, link.href, body.includes('#EXTINF') ? 'segment' : 'HLS', depth + 1)
      }
    }
  } catch (e) {
    log({
      track,
      provider,
      url,
      status,
      type,
      elapsed: Math.round(performance.now() - start),
      evidence: String(e),
    })
  }
}
try {
  const data = await loadMiruro(id, ep, undefined, true, (report) => {
    mirror = report.mirror
    slug = report.slug
    log({ ...report, class: report.evidence.includes('nodes') ? 'data' : 'err' })
  })
  for (const track of ['sub', 'dub'] as const)
    for (const p of providers(data.sources, track)) {
      await test(track, p.name, mediaUrl(p, name, ep), p.kind)
      if (p.subtitles[0] && !seen.has('subtitles'))
        await test(track, p.name, mediaUrl(p, name, ep, p.subtitles[0].file), 'sub')
    }
} catch (e) {
  log({ evidence: String(e) })
}
for (const kind of ['sub', 'dub', 'iframe', 'HLS', 'segment', 'subtitles'])
  if (!seen.has(kind)) {
    log({ track: kind === 'dub' || kind === 'sub' ? kind : '-', evidence: `${kind}: no verifiable response` })
    process.exitCode = 1
  }
