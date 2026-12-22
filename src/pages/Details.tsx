import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Clapperboard, Info, Play, Tv, X } from 'lucide-react'
import { motion } from 'framer-motion'
import {
  available,
  banner,
  useEpisodes,
  poster,
  text,
  title,
  useDetail,
  type Episode,
  type Show,
} from '../lib/catalog'
import { useLibrary } from '../lib/store'
import { useNavigation } from '../lib/focus'
import { useText } from '../lib/locale'
import {
  Art,
  Backdrop,
  Dialog,
  IconButton,
  Meta,
  PlayAction,
  Problem,
  Save,
  Score,
  ScrollBox,
  Synopsis,
} from '../shared/Controls'
import { Card, Rail, Row } from '../features/Cards'
import { SourcePicker } from '../features/Sources'
import { SeasonPicker } from '../features/SeasonPicker'

function EpisodeRow({ show, episode: ep, current }: { show: Show; episode: Episode; current: boolean }) {
  const { t, duration, date } = useText()
  const { go } = useNavigation()
  const p = useLibrary((s) => s.history[show.id]?.positions[ep.number])
  return (
    <button
      className="episode-row"
      data-focus={`ep-${show.id}-${ep.number}`}
      onClick={() => go(`watch/${show.id}/${ep.number}`)}
    >
      <span className="episode-still">
        <Art wide src={ep.thumbnail || banner(show)} backup={banner(show) || poster(show)} alt="" />
        <span className="episode-hover">
          <Play fill="currentColor" />
        </span>
        {p && (
          <span className="watch-progress">
            <i style={{ width: `${p.finished ? 100 : (100 * p.time) / Math.max(1, p.length)}%` }} />
          </span>
        )}
      </span>
      <span className="episode-data">
        <strong>
          {ep.number}. {ep.title || `${t('episode')} ${ep.number}`}
          {current && <span className="next-badge">{t('up-next')}</span>}
        </strong>
        <span className="episode-time">
          {[duration(ep.duration), date(ep.date)].filter(Boolean).join('  ·  ')}
        </span>
        {ep.description && <span className="episode-note">{text(ep.description)}</span>}
      </span>
    </button>
  )
}
const selectedSeason = new Map<number, number>()
function Episodes({ show, seasons }: { show: Show; seasons: Show[] }) {
  const { t, episodes } = useText()
  const [id, select] = useState(() => selectedSeason.get(show.id) || show.id)
  const q = useEpisodes(id)
  const history = useLibrary((s) => s.history[id])
  const current = history?.episode || 1
  const [limit, expand] = useState(Math.max(current + 4, 30))
  const more = q.list.length > limit
  return (
    <section className="episode-section">
      <div className="section-title">
        <div>
          <h2>{t('episodes')}</h2>
          {q.show && (
            <p className="season-summary">
              {t('season')}{' '}
              {Math.max(
                0,
                seasons.findIndex((s) => s.id === id)
              ) + 1}{' '}
              · {episodes(q.show.episodes || q.list.length) || t('noEpisodes')}
            </p>
          )}
        </div>
        <SeasonPicker
          seasons={seasons}
          id={id}
          change={(n) => {
            selectedSeason.set(show.id, n)
            select(n)
            expand(Math.max(30, (useLibrary.getState().history[n]?.episode || 1) + 4))
          }}
        />
      </div>
      <motion.div
        key={id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
      >
        {q.isPending ? (
          <div className="episode-loading skeleton" />
        ) : q.list.length && q.show ? (
          <>
            {q.list.slice(0, limit).map((ep) => (
              <EpisodeRow
                key={ep.number}
                episode={ep}
                show={q.show!}
                current={ep.number === current && !history?.positions[current]?.finished}
              />
            ))}
            {more && (
              <button className="control glass episode-more" onClick={() => expand(limit + 50)}>
                {t('loadMore')}
              </button>
            )}
          </>
        ) : q.isError || q.remote.isError ? (
          <Problem
            message={t('noEpisodes')}
            retry={() => {
              q.refetch()
              q.remote.refetch()
            }}
          />
        ) : (
          <p className="empty-episodes">{t('noEpisodes')}</p>
        )}
      </motion.div>
    </section>
  )
}
export function Details() {
  const id = Number(useParams().id)
  const q = useDetail(id)
  const s = q.show
  const { t, episodes, duration } = useText()
  const [modal, open] = useState<'trailer' | 'info' | 'more' | ''>('')
  const current = useLibrary((x) => x.history[id]?.episode) || 1
  const { back } = useNavigation()
  const close = () => open('')
  useEffect(() => {
    if (s) document.title = title(s) + ' – Flex'
    return () => {
      document.title = 'Flex'
    }
  }, [s])
  if (!s)
    return (
      <main className="page">
        {q.isPending ? (
          <div className="detail-loading skeleton" />
        ) : (
          <>
            <Problem message={t('failedLoad')} retry={() => q.refetch()} />
            <button data-default className="control glass" onClick={back}>
              {t('back')}
            </button>
          </>
        )}
      </main>
    )
  const trailer = s.trailer?.site === 'youtube' && /^[\w-]+$/.test(s.trailer.id) ? s.trailer.id : null
  const cast = q.data?.cast || [],
    recs = q.data?.recs || []
  return (
    <main className="details-page">
      <section className="detail-hero">
        <Backdrop show={s} />
        <div className="detail-copy">
          <div className="kicker">
            <Tv />
            {t('anime')}
          </div>
          <h1 className={title(s).length > 44 ? 'long' : ''}>{title(s)}</h1>
          <Meta show={s} detail />
          {s.genres?.length ? <p className="genres">{s.genres.slice(0, 5).join(' · ')}</p> : null}
          <Synopsis show={s} />
          <div className="actions detail-actions" data-group="detail-actions">
            <PlayAction show={s} primary />
            <button className="control glass secondary" onClick={() => open(trailer ? 'trailer' : 'info')}>
              {trailer ? <Clapperboard /> : <Info />}
              {t(trailer ? 'trailer' : 'moreInfo')}
            </button>
            <Save show={s} />
            {available(s) > 0 && <SourcePicker id={s.id} ep={current} />}
          </div>
        </div>
        <div className="corner-score">
          <Score score={s.averageScore} />
        </div>
      </section>
      <Episodes show={s} seasons={q.data?.seasons || [s]} />
      {cast.length > 0 && (
        <section className="cast">
          <div className="section-title">
            <h2>{t('cast')}</h2>
          </div>
          <Rail id="cast">
            <div className="cast-list" role="list">
              {cast.map(({ character, actor }, i) => (
                <div
                  className="cast-member"
                  key={i}
                  role="listitem"
                  data-item
                  data-focusable
                  data-focus={`cast-${s.id}-${i}`}
                  tabIndex={i === 0 ? 0 : -1}
                >
                  <div className="cast-pics">
                    <Art round src={character.image?.large} alt={character.name.full} />
                    {actor && <Art round src={actor.image?.large} alt={actor.name.full} />}
                  </div>
                  <strong>{character.name.full}</strong>
                  {actor && (
                    <>
                      <span>{actor.name.full}</span>
                      <small>{actor.languageV2}</small>
                    </>
                  )}
                </div>
              ))}
            </div>
          </Rail>
        </section>
      )}
      {recs.length >= 3 && <Row label={t('moreWatch')} list={recs.slice(0, 16)} more={() => open('more')} />}
      {modal === 'trailer' && (
        <Dialog heading={t('trailer')} close={close} variant="trailer" showClose={false}>
          <IconButton className="trailer-close" label={t('close')} onClick={close}>
            <X />
          </IconButton>
          <iframe
            title={`${title(s)} ${t('trailer')}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            src={`https://www.youtube-nocookie.com/embed/${trailer}?autoplay=1&rel=0`}
            allowFullScreen
          />
        </Dialog>
      )}
      {modal === 'info' && (
        <Dialog heading={title(s)} close={close}>
          <ScrollBox>
            <div className="about">
              <Meta show={s} />
              <p>{[episodes(s.episodes), duration(s.duration), s.title.native].filter(Boolean).join(' · ')}</p>
              <p>{text(s.description)}</p>
            </div>
          </ScrollBox>
        </Dialog>
      )}
      {modal === 'more' && (
        <Dialog heading={t('moreWatch')} close={close} variant="more-list">
          <ScrollBox>
            <div className="poster-grid">
              {recs.slice(0, 48).map((a, i) => (
                <Card key={a.id} section="more" show={a} index={i} />
              ))}
            </div>
          </ScrollBox>
        </Dialog>
      )}
    </main>
  )
}
