import { useEffect, useRef, useState } from 'react'
import { Bookmark, History, SearchX } from 'lucide-react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { library, seasonLabel, useFeed, type Feed } from '../lib/catalog'
import { useText } from '../lib/locale'
import { useNavigation } from '../lib/focus'
import { Card } from '../features/Cards'
import { Picker, Problem } from '../shared/Controls'

const loaded = new Map<string, number>()
export function Grid({ feed }: { feed: Feed }) {
  const location = useLocation()
  const { t } = useText()
  const { go } = useNavigation()
  const [params, setParams] = useSearchParams()
  const genre = params.get('genre') || ''
  const offset = Number(params.get('season')) || 0
  const [count, setCount] = useState(() => loaded.get(location.key) || 24)
  useEffect(() => {
    if (loaded.size > 80) loaded.clear()
    loaded.set(location.key, count)
  }, [location.key, count])
  const q = useFeed(feed, genre, offset)
  const guard = useRef<HTMLDivElement>(null)
  const change = (key: string, value: string) => {
    setCount(24)
    if (value) params.set(key, value)
    else params.delete(key)
    setParams(params, { replace: true, state: { ...location.state, stay: true } })
  }
  const hasMore = count < q.list.length || q.more
  const load = () => {
    if (count >= q.list.length && q.more && !q.fetching) void q.load()
    setCount((x) => x + 24)
  }
  useEffect(() => {
    const n = guard.current
    if (!n || !hasMore || q.fetching) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) load()
      },
      { rootMargin: '380px' }
    )
    io.observe(n)
    return () => io.disconnect()
  })
  const saved = feed === 'saved',
    upNext = feed === 'up-next'
  return (
    <main className="page grid-page">
      <div className="grid-heading">
        <h1>{t(feed === 'trending' ? 'trendingLately' : feed)}</h1>
        <div className="filters">
          {feed === 'seasonal' && (
            <Picker
              label={t('season')}
              value={String(offset)}
              plain
              choices={Array.from({ length: 14 }, (_, i) => ({
                value: String(1 - i),
                label: seasonLabel(1 - i),
              }))}
              change={(v) => change('season', v)}
            />
          )}
          {(feed === 'browse' || feed === 'seasonal') && (
            <Picker
              label={t('genre')}
              value={genre}
              plain
              choices={[
                { value: '', label: t('allGenres') },
                ...library.genres.map((g) => ({ value: g, label: g })),
              ]}
              change={(v) => change('genre', v)}
            />
          )}
        </div>
      </div>
      {q.loading ? (
        <div className="tile-grid">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="grid-loading skeleton" />
          ))}
        </div>
      ) : q.list.length ? (
        <>
          <div className="tile-grid">
            {q.list.slice(0, count).map((s, i) => (
              <Card key={s.id} show={s} section={feed} feed={feed} grid index={i} />
            ))}
          </div>
          {hasMore && (
            <div className="load-zone" ref={guard}>
              <button className="control glass" onClick={load} disabled={q.fetching}>
                {t(q.fetching ? 'loading' : 'loadMore')}
              </button>
            </div>
          )}
        </>
      ) : q.failed ? (
        <Problem message={t('failedLoad')} retry={() => q.retry()} />
      ) : (
        <div className="empty">
          {saved ? <Bookmark /> : upNext ? <History /> : <SearchX />}
          <h2>{t(saved ? 'emptySaved' : upNext ? 'emptyNext' : 'noResults')}</h2>
          {(saved || upNext) && (
            <>
              <p>{t(saved ? 'savedHint' : 'nextHint')}</p>
              <button data-default className="control primary" onClick={() => go('browse')}>
                {t('browse')}
              </button>
            </>
          )}
        </div>
      )}
    </main>
  )
}
