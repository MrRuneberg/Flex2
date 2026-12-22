import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { nextList, useLibrary } from './store'
import { loadMiruro, miruroMedia, miruroEpisodes } from './miruro'

export type Feed = 'browse' | 'trending' | 'seasonal' | 'new' | 'saved' | 'recommended' | 'up-next'
export type Show = {
  id: number
  type?: string
  isAdult?: boolean
  title: { english?: string | null; romaji: string; native?: string | null }
  synonyms?: string[]
  description?: string | null
  format?: string
  status?: string
  episodes?: number | null
  duration?: number | null
  averageScore?: number | null
  genres?: string[]
  startDate?: { year?: number; month?: number; day?: number }
  season?: string
  seasonYear?: number
  bannerImage?: string | null
  coverImage?: { extraLarge?: string; large?: string; color?: string }
  trailer?: { id: string; site: string } | null
  nextAiringEpisode?: { episode: number; airingAt: number } | null
}
type Person = { name: { full: string }; image?: { large?: string }; languageV2?: string }
export type Episode = {
  number: number
  title?: string
  description?: string
  thumbnail?: string
  date?: number
  duration?: number
}
type Detail = Show & {
  characters?: { edges: { node: Person; voiceActors: Person[] }[] }
  recommendations?: { nodes: { mediaRecommendation: Show | null }[] }
  relations?: { edges: { relationType: string; node: Show }[] }
  streamingEpisodes?: { title?: string; thumbnail?: string }[]
  airingSchedule?: { nodes: { episode: number; airingAt: number }[] }
}
type Seed = {
  catalog: Show[]
  feeds: Partial<Record<Feed, number[]>>
  posters: number[]
  banners: number[]
  details: number[]
  genres: string[]
  featured: number[]
  clips?: Record<string, number[]>
  captured?: number
  series?: number[][]
}
const snapshots = import.meta.glob<Seed>('../data/library.json', { import: 'default', eager: true })
export const library: Seed = Object.values(snapshots)[0] || {
  catalog: [],
  feeds: {},
  posters: [],
  banners: [],
  details: [],
  genres: [],
  featured: [],
}
const known = new Map(library.catalog.map((a) => [a.id, a]))
export const title = (s: Show) => s.title.english || s.title.romaji || s.title.native || ''
export const poster = (s: Show) =>
  library.posters.includes(s.id) ? `/art/p${s.id}.webp` : s.coverImage?.extraLarge || s.coverImage?.large
export const banner = (s: Show) =>
  library.banners.includes(s.id) ? `/art/b${s.id}.webp` : s.bannerImage || undefined
export function text(raw?: string | null) {
  if (!raw) return ''
  const stripped = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\(Source:.*$/is, '')
    .replace(/\s*(?:Note|Notes):.*$/is, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!stripped.includes('&')) return stripped
  const textarea = document.createElement('textarea')
  textarea.innerHTML = stripped
  return textarea.value
}
export function unique(list: (Show | null | undefined)[]): Show[] {
  const ids = new Set()
  return list.filter(
    (x): x is Show =>
      !!(x && x.id && (!x.type || x.type === 'ANIME') && !x.isAdult && !ids.has(x.id) && ids.add(x.id))
  )
}
function lookup(ids: number[]) {
  return unique(ids.map((id) => known.get(id)))
}
const core = `id type isAdult title{english romaji native} synonyms description format status episodes duration averageScore genres startDate{year month day} season seasonYear bannerImage coverImage{extraLarge large color} trailer{id site} nextAiringEpisode{episode airingAt}`
const queryDetails = `query FlexDetails($id:Int!){ Media(id:$id,type:ANIME,isAdult:false){${core} characters(perPage:14,sort:[ROLE,RELEVANCE]){edges{node{name{full} image{large}} voiceActors(language:JAPANESE){name{full} languageV2 image{large}}}} streamingEpisodes{title thumbnail} airingSchedule(perPage:50){nodes{airingAt episode}} relations{edges{relationType node{${core}}}} recommendations(perPage:15,sort:RATING_DESC){nodes{mediaRecommendation{${core}}}} }}`
let backoff = 0
async function ani<T>(query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  if (backoff > Date.now()) throw new Error('Rate limited')
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(9000)]) : AbortSignal.timeout(9000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (res.status === 429) backoff = Date.now() + Math.max(10, Number(res.headers.get('Retry-After')) || 60) * 1000
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  if (!json.data) throw new Error('No data')
  return json.data
}
function calendar(offset = 0) {
  const now = new Date()
  const q = Math.floor(now.getUTCMonth() / 3) + offset
  return {
    season: ['WINTER', 'SPRING', 'SUMMER', 'FALL'][((q % 4) + 4) % 4],
    year: now.getUTCFullYear() + Math.floor(q / 4),
  }
}
export function seasonLabel(offset: number) {
  const { season, year } = calendar(offset)
  return `${season.charAt(0)}${season.slice(1).toLowerCase()} ${year}`
}
function baseData(feed: Feed, genre: string, offset: number) {
  const fromSeed = lookup(library.feeds[feed] || [])
  const { season, year } = calendar(offset)
  return (
    offset && feed === 'seasonal'
      ? library.catalog.filter((x) => x.season === season && x.seasonYear === year)
      : fromSeed
  ).filter((x) => !genre || x.genres?.includes(genre))
}
export async function pageData(
  feed: Feed,
  page: number,
  genre = '',
  offset = 0,
  search = '',
  signal?: AbortSignal
) {
  const { season, year } = calendar(offset)
  const conditions = ['type:ANIME', 'isAdult:false']
  if (genre) conditions.push('genre:$genre')
  if (search) conditions.push('search:$search')
  if (feed === 'seasonal') conditions.push(`season:${season}`, `seasonYear:${year}`)
  if (feed === 'new') conditions.push('status_in:[RELEASING,FINISHED]', 'popularity_greater:3000')
  if (feed === 'trending') conditions.push('status_in:[RELEASING,FINISHED]', 'popularity_greater:240000')
  conditions.push(
    `sort:${search ? '[SEARCH_MATCH,POPULARITY_DESC]' : feed === 'new' ? 'START_DATE_DESC' : feed === 'trending' ? 'TRENDING_DESC' : 'POPULARITY_DESC'}`
  )
  const args = ['$page:Int!', genre ? '$genre:String' : '', search ? '$search:String' : '']
    .filter(Boolean)
    .join(',')
  const perPage = feed === 'trending' ? 50 : 24
  const data = await ani<{ Page: { media: Show[]; pageInfo: { hasNextPage: boolean } } }>(
    `query Library(${args}){Page(page:$page,perPage:${perPage}){pageInfo{hasNextPage} media(${conditions.join(',')}){${core}}}}`,
    { page, genre, search },
    signal
  )
  const list = unique(data.Page.media)
  list.forEach((s) => known.set(s.id, s))
  if (page === 1 && feed === 'trending') {
    const editorial = library.feeds.trending?.slice(0, 9) || []
    const order = (a: Show) => (editorial.includes(a.id) ? editorial.indexOf(a.id) : editorial.length)
    list.sort((a, b) => order(a) - order(b))
  }
  return { list, more: data.Page.pageInfo.hasNextPage }
}
export function useFeed(feed: Feed, genre = '', offset = 0) {
  const history = useLibrary((s) => s.history),
    saved = useLibrary((s) => s.saved)
  const next = useMemo(() => nextList(history), [history])
  const personal = feed === 'saved' || feed === 'up-next' || feed === 'recommended'
  const seed = useMemo(() => baseData(feed, genre, offset), [feed, genre, offset])
  const q = useInfiniteQuery({
    queryKey: ['catalog', feed, genre, offset],
    initialPageParam: 1,
    enabled: !personal,
    queryFn: ({ pageParam, signal }) => pageData(feed, pageParam, genre, offset, '', signal),
    getNextPageParam: (last, pages) => (last.more ? pages.length + 1 : undefined),
    initialData:
      seed.length && !genre && !offset
        ? { pages: [{ list: seed.slice(0, feed === 'trending' ? 50 : 24), more: true }], pageParams: [1] }
        : undefined,
    initialDataUpdatedAt: library.captured,
    staleTime: 3_600_000,
  })
  const list = useMemo(() => {
    if (feed === 'saved') return saved
    if (feed === 'up-next') return next
    if (feed === 'recommended') {
      const watched = unique([...saved, ...next])
      const primary = new Set(watched.map((x) => x.id))
      const counts: Record<string, number> = {}
      watched.forEach((x) => x.genres?.forEach((g) => (counts[g] = (counts[g] || 0) + 1)))
      const sim = (s: Show) => s.genres?.reduce((score, g) => score + (counts[g] || 0), 0) || 0
      const candidates = unique([
        ...baseData('recommended', '', 0),
        ...baseData('trending', '', 0),
        ...baseData('seasonal', '', 0),
        ...library.catalog,
      ]).filter((x) => !primary.has(x.id))
      return candidates.sort((a, b) => sim(b) - sim(a))
    }
    const live = q.data?.pages.flatMap((p) => p.list) || []
    return unique([...live, ...seed])
  }, [feed, seed, q.data, saved, next])
  return {
    list,
    loading: !personal && q.isPending,
    failed: q.isError,
    retry: q.refetch,
    more: !personal && !q.isError && q.hasNextPage,
    load: q.fetchNextPage,
    fetching: q.isFetching,
  }
}
export function useFeatured() {
  const initial = lookup(library.featured)
  const q = useQuery({
    queryKey: ['featured'],
    enabled: !initial.length,
    queryFn: async () => (await pageData('trending', 1)).list.filter((s) => !!s.bannerImage).slice(0, 5),
  })
  return initial.length ? initial : q.data || []
}
function getShow(id: number) {
  const { saved, history } = useLibrary.getState()
  return known.get(id) || saved.find((x) => x.id === id) || history[id]?.show
}
export function useDetail(id: number) {
  const q = useQuery({
    queryKey: ['detail', id],
    queryFn: async ({ signal }) => {
      let result: Detail | undefined
      if (library.details.includes(id)) {
        try {
          const r = await fetch(`/catalog/${id}.json`, { signal })
          if (r.ok) result = await r.json()
        } catch {
          /* A live query can still serve the title. */
        }
      }
      if (!result) {
        try {
          result = (await ani<{ Media: Detail }>(queryDetails, { id }, signal)).Media
        } catch (err) {
          if (signal.aborted) throw err
          if (!getShow(id)) {
            const m = await loadMiruro(id, 1, signal)
            result = miruroMedia(m, id)
            if (!result) throw err
          } else throw err
        }
      }
      if (!result || result.isAdult || result.type !== 'ANIME') throw new Error('No anime')
      const { characters, recommendations, relations, streamingEpisodes, airingSchedule, ...show } = result
      known.set(show.id, show)
      const related = unique(relations?.edges?.map((x) => x.node) || [])
      const connections =
        relations?.edges
          ?.filter(
            (x) =>
              ['PREQUEL', 'SEQUEL'].includes(x.relationType) &&
              ['TV', 'TV_SHORT', 'ONA'].includes(x.node.format || '') &&
              x.node.format === show.format
          )
          .map((x) => x.node) || []
      const series = lookup(library.series?.find((ids) => ids.includes(id)) || [])
      const seasons = unique([show, ...connections, ...series]).sort(
        (a, b) =>
          (a.startDate?.year || 0) * 12 +
          (a.startDate?.month || 0) -
          ((b.startDate?.year || 0) * 12 + (b.startDate?.month || 0))
      )
      const recs = unique([
        ...(recommendations?.nodes || []).map((x) => x.mediaRecommendation),
        ...related,
        ...library.catalog.filter((s) => (s.genres || []).filter((g) => show.genres?.includes(g)).length >= 2),
      ]).filter((x) => x.id !== id)
      ;[...related, ...recs].forEach((x) => {
        if (!known.has(x.id)) known.set(x.id, x)
      })
      const cast = (characters?.edges || [])
        .map((e) => ({ character: e.node, actor: e.voiceActors?.[0] }))
        .filter((e) => e.character?.name?.full)
      const dates = new Map((airingSchedule?.nodes || []).map((s) => [s.episode, s.airingAt]))
      const episodes = new Map<number, Episode>()
      // AniList sometimes supplies the whole franchise feed or a different
      // season's feed. Never silently label its first still as this season.
      const firstNumber = Math.min(
        ...(streamingEpisodes || []).map((item) => Number(item.title?.match(/^(?:Episode|E)\s*(\d+)/i)?.[1]) || 1)
      )
      const prequelCount = seasons
        .slice(
          0,
          seasons.findIndex((x) => x.id === id)
        )
        .reduce((a, s) => a + (s.episodes || 0), 0)
      const offset = prequelCount && firstNumber === prequelCount + 1 ? prequelCount : 0
      const mismatched = !!(
        prequelCount &&
        firstNumber === 1 &&
        show.episodes &&
        (streamingEpisodes?.length || 0) > show.episodes
      )
      for (const item of mismatched ? [] : streamingEpisodes || []) {
        const m = item.title?.match(/^(?:Episode|E)\s*(\d+)\s*[-:–]?\s*(.*)$/i)
        const n = m ? Number(m[1]) - offset : episodes.size + 1
        if (n < 1 || episodes.has(n) || (show.episodes && n > show.episodes)) continue
        const local = !offset && library.clips?.[id]?.includes(n)
        episodes.set(n, {
          number: n,
          title: m ? m[2] : item.title,
          thumbnail: local ? `/stills/${id}-${n}.webp` : item.thumbnail,
          date: dates.get(n),
          duration: show.duration || undefined,
        })
      }
      return { show, episodes, dates, cast, seasons, recs }
    },
  })
  return { ...q, show: q.data?.show || getShow(id) }
}
export function available(s?: Show, count = 0) {
  if (!s || s.status === 'NOT_YET_RELEASED') return 0
  return Math.max(0, s.nextAiringEpisode ? s.nextAiringEpisode.episode - 1 : s.episodes || count)
}
export function useEpisodes(id: number) {
  const q = useDetail(id)
  const needs =
    !!q.show &&
    q.show.status !== 'NOT_YET_RELEASED' &&
    !q.isPending &&
    (!q.data?.episodes.size || !q.data.episodes.has(1))
  const remote = useQuery({
    queryKey: ['episode-list', id],
    enabled: needs,
    queryFn: ({ signal }) => loadMiruro(id, 1, signal),
  })
  const list = useMemo(
    () => episodeList(q.show, q.data, miruroEpisodes(remote.data)),
    [q.show, q.data, remote.data]
  )
  return { ...q, list, remote }
}
function episodeList(s?: Show, detail?: ReturnType<typeof useDetail>['data'], miruro?: Episode[]): Episode[] {
  const source = detail?.episodes
  const count = available(s, Math.max(source?.size || 0, miruro?.length || 0))
  const map = new Map(miruro?.map((x) => [x.number, x]))
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1
    const a = source?.get(n),
      b = map.get(n)
    return {
      number: n,
      title: a?.title || b?.title,
      description: b?.description,
      thumbnail: a?.thumbnail || b?.thumbnail,
      date: a?.date || b?.date || detail?.dates?.get(n),
      duration: a?.duration || b?.duration || s?.duration || undefined,
    }
  })
}
