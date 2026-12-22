import Fuse from 'fuse.js'
import type { Show } from './catalog'
const normalize = (s = '') =>
  s
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
type Document = { primary: string; alternate: string; aliases: string; show: Show }
let index: Fuse<Document>
let size = 0,
  average = 1
const freq = new Map<string, number>()
// Myers bit-vector edit distance for the short, normalized words used in search.
function distance(a: string, b: string) {
  const n = a.length
  if (!n || n > 31) return a === b ? 0 : Math.max(n, b.length)
  const masks: Record<string, number> = Object.create(null)
  for (let i = 0; i < n; i++) masks[a[i]] = (masks[a[i]] || 0) | (1 << i)
  const high = 1 << (n - 1)
  let pos = -1,
    neg = 0,
    dist = n
  for (let j = 0; j < b.length; j++) {
    const eq = masks[b[j]] || 0,
      x = eq | neg,
      h = (((eq & pos) + pos) ^ pos) | eq
    let p = neg | ~(h | pos),
      m = pos & h
    if (p & high) dist++
    else if (m & high) dist--
    p = (p << 1) | 1
    m <<= 1
    pos = m | ~(x | p)
    neg = p & x
  }
  return dist
}
self.onmessage = (e: MessageEvent<{ data?: Show[]; q?: string }>) => {
  if (e.data.data) {
    const docs = e.data.data.map((show) => ({
      primary: normalize(show.title.english || show.title.romaji),
      alternate: normalize([show.title.romaji, show.title.native].join(' ')),
      aliases: normalize(show.synonyms?.join(' ')),
      show,
    }))
    size = docs.length
    freq.clear()
    let total = 0
    for (const d of docs) {
      const tokens = [d.primary, d.alternate, d.aliases].join(' ').split(' ')
      total += tokens.length
      for (const term of new Set(tokens)) freq.set(term, (freq.get(term) || 0) + 1)
    }
    average = total / Math.max(1, size)
    index = new Fuse(docs, {
      keys: [
        { name: 'primary', weight: 0.62 },
        { name: 'alternate', weight: 0.27 },
        { name: 'aliases', weight: 0.11 },
      ],
      threshold: 0.4,
      ignoreLocation: true,
      includeScore: true,
    })
    return
  }
  const query = normalize(e.data.q)
  if (!index || !query) {
    self.postMessage({ q: e.data.q, items: [] })
    return
  }
  const words = [...new Set(query.split(' '))].slice(0, 12)
  const score = new Map<Document, { points: number; hits: number }>()
  for (const word of words) {
    const idf = Math.log(1 + (size - (freq.get(word) || 0) + 0.5) / ((freq.get(word) || 0) + 0.5))
    for (const hit of index.search(word, { limit: 600 })) {
      const d = hit.item
      const r = score.get(d) || { points: 0, hits: 0 }
      r.hits++
      const tf = [d.primary, d.alternate, d.aliases].map(
        (a) => a.split(' ').filter((t) => t.startsWith(word)).length
      )
      const f = tf[0] * 4 + tf[1] * 1.6 + tf[2] * 0.6
      const norm =
        1.2 * (0.25 + (0.75 * [d.primary, d.alternate, d.aliases].join(' ').split(' ').length) / average)
      r.points += (idf * f * 2.2) / (f + norm) + (1 - (hit.score || 0)) * 2
      score.set(d, r)
    }
  }
  const items = [...score]
    .filter(([, v]) => v.hits >= Math.ceil(words.length * 0.75))
    .map(([d, r]) => {
      const tokens = d.primary.split(' ')
      const leading = words.every(
        (word, i) => tokens[i] && (tokens[i].startsWith(word) || distance(word, tokens[i]) / word.length <= 0.4)
      )
      const boost =
        d.primary === query
          ? 100
          : leading
            ? 30 + (30 * words.length) / tokens.length
            : d.primary.includes(query)
              ? 17
              : d.alternate.includes(query)
                ? 10
                : 0
      return { s: d.show, rank: r.points + boost + (d.show.genres ? 3 : 0) }
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 72)
    .map((x) => x.s)
  self.postMessage({ q: e.data.q, items })
}
