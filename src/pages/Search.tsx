import { useEffect, useRef, useState } from 'react'
import { Search as Magnifier, X, LoaderCircle } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { library, pageData, unique, useFeed, type Show } from '../lib/catalog'
import { useText } from '../lib/locale'
import { useNavigation } from '../lib/focus'
import { Card } from '../features/Cards'

// Keep the previous search and its grid positions for instant restoration on Back.
let recent: { query: string; local: Show[]; remote: Show[] } | undefined

export function SearchPage() {
  const { t } = useText()
  const { back } = useNavigation()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [restored] = useState(() => (recent?.query === q.trim() ? recent : undefined))
  const [busy, setBusy] = useState(!!q && !restored)
  const [local, setLocal] = useState<Show[]>(restored?.local || [])
  const [remote, setRemote] = useState<Show[]>(restored?.remote || [])
  const [shown, setShown] = useState(restored?.query || '')
  const fallback = useFeed('browse')
  const input = useRef<HTMLInputElement>(null)
  const worker = useRef<Worker>()
  const latest = useRef('')
  const update = (value: string) => {
    setQ(value)
    setBusy(!!value.trim())
    if (!value.trim()) {
      setLocal([])
      setRemote([])
      setShown('')
    }
  }
  useEffect(() => {
    const w = new Worker(new URL('../lib/search.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.postMessage({ data: library.catalog })
    w.onmessage = (e) => {
      if (e.data.q === latest.current) {
        setLocal(e.data.items)
        setShown(e.data.q)
        setBusy(false)
      }
    }
    const controller = new AbortController()
    fetch('/catalog/search.json', { signal: controller.signal })
      .then((r) => r.json())
      .then((items) => {
        w.postMessage({ data: unique([...library.catalog, ...items]) })
        if (latest.current) w.postMessage({ q: latest.current })
      })
      .catch(() => {})
    return () => {
      controller.abort()
      w.terminate()
    }
  }, [])
  useEffect(() => {
    const term = q.trim()
    latest.current = term
    const u = new URL(location.href)
    if (term) u.searchParams.set('q', term)
    else u.searchParams.delete('q')
    history.replaceState(history.state, '', u)
    if (!term) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      worker.current?.postMessage({ q: term })
      pageData('browse', 1, '', 0, term, controller.signal)
        .then((a) => {
          if (latest.current === term) setRemote(a.list)
        })
        .catch(() => {
          if (latest.current === term) setRemote([])
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q])
  useEffect(() => {
    if (shown) recent = { query: shown, local, remote }
  }, [shown, local, remote])
  const complete = new Map(remote.map((s) => [s.id, s]))
  const results = local.map((s) => complete.get(s.id) || s)
  const items = shown ? unique([...results.slice(0, 8), ...remote, ...results]) : fallback.list.slice(0, 18)
  return (
    <main className="page search-page">
      <div className="search-zone">
        <div className="search-field">
          <Magnifier />
          <input
            ref={input}
            data-default
            data-focus="query"
            aria-label={t('searchHint')}
            value={q}
            type="search"
            maxLength={120}
            placeholder={t('searchHint')}
            onChange={(e) => update(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          {busy ? (
            <LoaderCircle className="spinner" />
          ) : (
            q && (
              <button
                className="bare-icon"
                aria-label={t('clear')}
                onClick={() => {
                  update('')
                  input.current?.focus()
                }}
              >
                <X />
              </button>
            )
          )}
        </div>
        <button className="cancel" onClick={back}>
          {t('cancel')}
        </button>
      </div>
      <h2>{t(shown ? 'results' : 'suggested')}</h2>
      {!items.length && !busy ? (
        <div className="empty">
          <h2>{t('noResults')}</h2>
        </div>
      ) : (
        <div className="poster-grid" key={shown}>
          {items.map((s, i) => (
            <Card section="search" search={shown} key={s.id} show={s} index={i} />
          ))}
        </div>
      )}
    </main>
  )
}
