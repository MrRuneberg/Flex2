import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useFeatured, useFeed, title, text, type Feed, type Show } from '../lib/catalog'
import { useText } from '../lib/locale'
import { Actions, Backdrop, IconButton, Meta } from '../shared/Controls'
import { Row } from '../features/Cards'

const editorial: Record<number, string> = {
  113415:
    'To save his friends, Yuji Itadori swallows a cursed object and becomes the host of Ryomen Sukuna, the King of Curses.',
  101922:
    'After a demon attacks his family, Tanjiro takes up the sword to save his sister and turn her human again.',
  154587: 'An elven mage retraces her old party’s journey to understand the friends she has outlived.',
  171018: 'Momo believes in ghosts. Okarun believes in aliens. One wild dare proves them both right.',
  16498:
    'Humanity lives behind towering walls to escape the Titans. When one breaks through, Eren vows to fight back.',
}
function Title({ show }: { show: Show }) {
  const [failed, setFailed] = useState(false)
  if (editorial[show.id] && !failed)
    return (
      <h1 className={`hero-title graphic-title graphic-${show.id}`}>
        <img
          src={show.id === 113415 ? '/art/jujutsu.webp' : `/art/title-${show.id}.webp`}
          width="880"
          height="240"
          fetchPriority="high"
          alt={title(show)}
          onError={() => setFailed(true)}
        />
      </h1>
    )
  return <h1 className={`hero-title ${title(show).length > 26 ? 'long' : ''}`}>{title(show)}</h1>
}
function Billboard() {
  const shows = useFeatured()
  const { t } = useText()
  const [index, select] = useState(() => Number(sessionStorage.getItem('flex:slide')) || 0)
  const slide = index % Math.max(1, shows.length)
  const s = shows[slide]
  const reduced = useReducedMotion()
  function choose(i: number) {
    const n = (i + shows.length) % shows.length
    select(n)
    sessionStorage.setItem('flex:slide', String(n))
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'MediaTrackNext') choose(slide + 1)
      if (e.key === 'MediaTrackPrevious') choose(slide - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!s) return <section className="hero skeleton" />
  return (
    <section className="hero" aria-label={t('featured')} aria-roledescription="carousel">
      <AnimatePresence initial={false}>
        <motion.div
          className="scene"
          key={s.id}
          initial={{ opacity: 0, scale: reduced ? 1 : 1.02 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.12 : 0.5 }}
        >
          <Backdrop show={s} home />
        </motion.div>
      </AnimatePresence>
      <motion.div className="hero-copy" initial={false} animate={{ opacity: 1, y: 0 }} aria-live="polite">
        <motion.div
          key={s.id}
          initial={{ opacity: 0, y: reduced ? 0 : 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.12 : 0.45, ease: [0.2, 0.75, 0.25, 1] }}
        >
          <Title show={s} />
          <Meta show={s} />
          <p className="hero-synopsis">{editorial[s.id] || text(s.description)}</p>
        </motion.div>
        <Actions show={s} primary />
      </motion.div>
      <div className="carousel-dock">
        <div className="pagination" data-group="dots">
          {shows.map((a, i) => (
            <button
              key={a.id}
              aria-label={`${t('featured')}: ${title(a)}`}
              aria-current={i === slide ? 'true' : undefined}
              onClick={() => choose(i)}
            >
              <span />
            </button>
          ))}
        </div>
        <div className="hero-arrows" data-group="hero-controls">
          <IconButton label={t('previous')} onClick={() => choose(slide - 1)}>
            <ChevronLeft />
          </IconButton>
          <IconButton label={t('next')} onClick={() => choose(slide + 1)}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>
    </section>
  )
}
function Shelf({ feed }: { feed: Feed }) {
  const q = useFeed(feed)
  const { t } = useText()
  return (
    <Row
      list={q.list.slice(0, 20)}
      label={t(feed)}
      path={feed}
      loading={q.loading}
      failed={q.failed}
      retry={q.retry}
    />
  )
}
export function Home() {
  return (
    <main>
      <Billboard />
      <div className="home-rows">
        {(['up-next', 'trending', 'seasonal', 'recommended', 'new'] as const).map((feed) => (
          <Shelf feed={feed} key={feed} />
        ))}
      </div>
    </main>
  )
}
