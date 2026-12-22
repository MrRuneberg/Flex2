import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  Captions,
  Check,
  ChevronRight,
  CircleAlert,
  Gauge,
  Languages,
  Layers,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { available, banner, poster, text, title, useDetail, useEpisodes, type Show } from '../lib/catalog'
import { clock, useText } from '../lib/locale'
import {
  config,
  loadMiruro,
  mediaUrl,
  providers,
  relayUrl,
  toVtt,
  sourceName,
  tracks,
  type Source,
  type Track,
} from '../lib/miruro'
import { useLibrary, usePrefs } from '../lib/store'
import { useNavigation } from '../lib/focus'
import { Art, Backdrop, Dialog, IconButton, Meta, Problem, ScrollBox } from '../shared/Controls'
import { Rail } from '../features/Cards'
import { captionCSS } from '../lib/captions'
import { SourcePicker, type Status } from '../features/Sources'
import { SeasonPicker } from '../features/SeasonPicker'
import './player.css'

const err = (status?: number) => (status ? `HTTP ${status}` : 'Unavailable')
function Frame({ source, ready, fail }: { source: Source; ready: () => void; fail: (r: string) => void }) {
  const ref = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const timeout = setTimeout(() => fail('Unavailable'), 25000)
    const message = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.origin !== new URL(source.url).origin) return
      let data = ''
      try {
        data = typeof e.data === 'string' ? e.data : JSON.stringify(e.data) || ''
      } catch {
        return
      }
      if (/can.t be embedded in a sandboxed frame|sandbox not allowed/i.test(data)) fail('Sandbox blocked')
      else if (/"(event|type)"\s*:\s*"(playing|timeupdate)"/i.test(data)) {
        clearTimeout(timeout)
        ready()
      } else if (/"(event|type)"\s*:\s*"error"/.test(data)) fail('Unavailable')
    }
    window.addEventListener('message', message)
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('message', message)
    }
  }, [source, fail, ready])
  return (
    <iframe
      ref={ref}
      title={sourceName(source.name)}
      src={source.url}
      allow="fullscreen; autoplay; encrypted-media; picture-in-picture"
      sandbox="allow-scripts allow-same-origin allow-presentation"
      onError={() => fail('Unavailable')}
    />
  )
}
function EpisodeShelf({ show, ep, change }: { show: Show; ep: number; change: (id: number, n: number) => void }) {
  const [id, setId] = useState(show.id)
  const q = useEpisodes(id)
  const base = useDetail(show.id)
  const { t } = useText()
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (q.list.length && ref.current) {
      ref.current.focus({ preventScroll: true })
      ref.current.scrollIntoView({ block: 'nearest', inline: 'center' })
    }
  }, [id, q.list])
  return (
    <div className="shelf-body">
      <SeasonPicker id={id} seasons={base.data?.seasons || [show]} change={setId} />
      <Rail id="playing">
        {q.list.map((a) => (
          <button
            ref={a.number === (id === show.id ? ep : 1) ? ref : undefined}
            className="shelf-tile"
            data-item
            tabIndex={a.number === (id === show.id ? ep : 1) ? 0 : -1}
            key={a.number}
            data-current={id === show.id && ep === a.number}
            onClick={() => change(id, a.number)}
          >
            <Art wide src={a.thumbnail || banner(q.show || show)} backup={poster(show)} />
            <span>
              {a.number}. {a.title || `${t('episode')} ${a.number}`}
            </span>
          </button>
        ))}
      </Rail>
      {!q.list.length && <p>{t(q.isPending ? 'loading' : 'noEpisodes')}</p>}
    </div>
  )
}
export default function Player() {
  const params = useParams()
  const id = Number(params.id),
    ep = Number(params.episode)
  const { t } = useText()
  const { back, go } = useNavigation()
  const { show, data, isError, refetch } = useDetail(id)
  const [position] = useState(() => useLibrary.getState().history[id]?.positions[ep])
  const [resume, ask] = useState(!!position && !position.finished && position.time > 5)
  const start = useRef(0)
  const prefs = usePrefs()
  const [pass, retry] = useState(0)
  const [status, mark] = useState<Status>({})
  const [attempt, setAttempt] = useState(0)
  const [end, setEnd] = useState(false),
    [paused, setPaused] = useState(true),
    [hidden, hide] = useState(false),
    [full, setFull] = useState(false)
  const [shelf, open] = useState<'' | 'episodes' | 'info' | 'chapters' | 'captions' | 'audio' | 'speed'>('')
  const [sub, setSub] = useState(-1),
    [cue, setCue] = useState('')
  const [muted, mute] = useState(false),
    [volume, level] = useState(1)
  const [time, setTime] = useState(0),
    [length, setLength] = useState(0),
    [buffered, buffer] = useState(0)
  const video = useRef<HTMLVideoElement>(null)
  const player = useRef<HTMLElement>(null)
  const q = useQuery({
    queryKey: ['stream', id, ep, pass],
    enabled: !!show && !resume,
    staleTime: config.ttl,
    queryFn: ({ signal }) => loadMiruro(id, ep, signal, pass > 0),
    retry: false,
  })
  const list = useMemo(() => {
    const items = q.data ? providers(q.data.sources, prefs.track) : []
    return items.sort((a, b) => Number(b.name === prefs.provider) - Number(a.name === prefs.provider))
  }, [q.data, prefs.track, prefs.provider])
  const source: Source | undefined = list[attempt]
  const iframe = source?.kind === 'iframe'
  const unavailable = !!q.error || (q.isSuccess && !source)
  const ready = useCallback(() => {
    if (source) mark((s) => (s[source.name] === 'ready' ? s : { ...s, [source.name]: 'ready' }))
  }, [source])
  const failed = useRef('')
  const fail = useCallback(
    (reason: string) => {
      if (!source || failed.current === source.name) return
      failed.current = source.name
      mark((m) => ({ ...m, [source.name]: reason }))
      setAttempt((i) => i + 1)
    },
    [source]
  )
  const working = source && status[source.name] === 'ready'
  const total = available(show, data?.episodes.size)
  const next = ep < total
  const switchTo = useCallback(
    (a: number, n: number) => {
      open('')
      if (n === ep && a === id) return
      go(`watch/${a}/${n}`, true)
    },
    [id, ep, go]
  )
  const active: Status = source && !working ? { ...status, [source.name]: 'loading' } : status
  function reload() {
    failed.current = ''
    mark({})
    setAttempt(0)
    retry((x) => x + 1)
    open('')
    setEnd(false)
  }
  function choose(track: Track, name: string) {
    if (video.current?.currentTime) start.current = video.current.currentTime
    prefs.set({ track, provider: name })
    reload()
  }
  const timer = useRef(0)
  const wake = useCallback(() => {
    hide(false)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (!document.querySelector('dialog[open]')) hide(true)
    }, 3300)
  }, [])
  const seek = useCallback((time: number) => {
    const v = video.current
    if (!v || !Number.isFinite(v.duration)) return
    v.currentTime = Math.min(v.duration, Math.max(0, time))
    setTime(v.currentTime)
  }, [])
  const toggle = useCallback(() => {
    const v = video.current
    if (!v) return
    if (v.paused) void v.play().catch(() => setPaused(true))
    else v.pause()
  }, [])
  const fullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (player.current?.requestFullscreen) await player.current.requestFullscreen()
      else
        (
          video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
        )?.webkitEnterFullscreen?.()
    } catch {
      setFull(!!document.fullscreenElement)
    }
  }, [])
  const close = useCallback(() => {
    open('')
    wake()
  }, [wake])
  const track = source?.subtitles[sub]
  useEffect(() => {
    const root = player.current,
      chrome = root?.querySelector<HTMLElement>('.player-bottom')
    if (!root || !chrome) return
    const size = new ResizeObserver(() => root.style.setProperty('--chrome-height', `${chrome.offsetHeight}px`))
    size.observe(chrome)
    return () => size.disconnect()
  }, [working, end, resume])
  useEffect(() => {
    const onChange = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    const frame = requestAnimationFrame(wake)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer.current)
      document.removeEventListener('fullscreenchange', onChange)
    }
  }, [wake])
  useEffect(() => {
    if (!source || !show || iframe || resume) return
    if (!video.current) return
    const v = video.current
    let destroyed = false
    let detach = () => {}
    let fallback = false
    let timed = 0
    const url = mediaUrl(source, show.title.romaji, ep)
    const prev = usePrefs.getState()
    v.playbackRate = prev.speed
    const primary = source.subtitles.findIndex((a) => a.default)
    setSub(prev.subtitles && source.subtitles.length ? Math.max(primary, 0) : -1)
    function launch(uri: string) {
      clearTimeout(timed)
      timed = window.setTimeout(() => fail('Unavailable'), 18000)
      import('hls.js')
        .then(({ default: Hls }) => {
          if (destroyed) return
          const reject = (code?: number) => {
            if (destroyed) return
            if (!code && !fallback) {
              fallback = true
              detach()
              launch(relayUrl(url))
            } else fail(err(code))
          }
          if (Hls.isSupported()) {
            const hls = new Hls({
              maxBufferLength: 30,
              enableWorker: true,
              renderTextTracksNatively: false,
              manifestLoadingMaxRetry: 0,
              levelLoadingMaxRetry: 1,
              fragLoadingMaxRetry: 1,
            })
            hls.on(Hls.Events.ERROR, (_, e) => {
              if (e.fatal) reject(e.response?.code)
            })
            hls.attachMedia(v)
            hls.loadSource(uri)
            detach = () => hls.destroy()
          } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
            const error = () => reject()
            v.addEventListener('error', error)
            v.src = uri
            detach = () => v.removeEventListener('error', error)
          } else fail('Unavailable')
        })
        .catch(() => fail('Unavailable'))
    }
    const play = () => {
      if (start.current > 0) v.currentTime = start.current
      v.playbackRate = usePrefs.getState().speed
      void v.play().catch(() => setPaused(true))
    }
    const verified = () => {
      clearTimeout(timed)
      ready()
    }
    v.addEventListener('loadedmetadata', play, { once: true })
    v.addEventListener('canplay', verified)
    launch(url)
    return () => {
      destroyed = true
      clearTimeout(timed)
      v.removeEventListener('loadedmetadata', play)
      v.removeEventListener('canplay', verified)
      detach()
      v.pause()
      v.removeAttribute('src')
      v.load()
    }
  }, [source, ep, show, iframe, resume, fail, ready])
  useEffect(() => {
    const v = video.current
    if (v) {
      v.playbackRate = prefs.speed
      v.muted = muted
      v.volume = volume
    }
  }, [prefs.speed, muted, volume, source])
  useEffect(() => {
    // hls.js clears existing cues when it attaches its MediaSource. Mount our
    // hidden text track only once that media is ready, not on initial render.
    const v = video.current
    if (!working || !v || !track || !source || !show || !prefs.subtitles) return
    const controller = new AbortController()
    const tag = document.createElement('track')
    let blob = ''
    const url = mediaUrl(source, show.title.romaji, ep, track.file)
    fetch(url, { signal: controller.signal })
      .catch(() => fetch(relayUrl(url), { signal: controller.signal }))
      .then(async (r) => {
        if (!r.ok) throw new Error()
        const data = toVtt(await r.text())
        if (controller.signal.aborted) return
        blob = URL.createObjectURL(new Blob([data], { type: 'text/vtt' }))
        tag.kind = 'subtitles'
        tag.src = blob
        tag.label = track.label || track.language || 'Subtitles'
        v.append(tag)
        tag.track.mode = 'hidden'
        tag.track.oncuechange = () => {
          const lines = Array.from(tag.track.activeCues || []).map((x) => text((x as VTTCue).text))
          setCue(lines.join('\n'))
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSub(-1)
      })
    return () => {
      setCue('')
      controller.abort()
      tag.track.oncuechange = null
      tag.remove()
      if (blob) URL.revokeObjectURL(blob)
    }
  }, [working, track, source, show, ep, prefs.subtitles])
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || e.altKey || e.metaKey || e.ctrlKey) return
      const key = e.key.toLowerCase()
      wake()
      if (['escape', 'goback'].includes(key)) {
        e.preventDefault()
        if (document.fullscreenElement) void fullscreen()
        else back()
        return
      }
      if (key === 'f') {
        void fullscreen()
        return
      }
      if (key === 'i') {
        open('info')
        return
      }
      if (key === 'e') {
        open('episodes')
        return
      }
      if (!source || resume || end || iframe) return
      const active = document.activeElement as HTMLElement
      const onRange = active?.tagName === 'INPUT'
      if (key === ' ' || key === 'mediaplaypause' || key === 'mediaplay') {
        toggle()
      } else if (key === 'mediapause') {
        video.current?.pause()
      } else if (key === 'm') mute((x) => !x)
      else if (key === 'c') {
        if (!source.subtitles.length) open('captions')
        else {
          setSub(sub < 0 ? 0 : -1)
          usePrefs.getState().set({ subtitles: sub < 0 })
        }
      } else if (onRange) return
      else if (key === 'arrowleft' || key === 'arrowright')
        seek((video.current?.currentTime || 0) + (key === 'arrowleft' ? -10 : 10))
      else if (key === 'arrowup' && e.shiftKey) open('episodes')
      else if (key === 'arrowup' || key === 'arrowdown') {
        mute(false)
        level((x) => Math.max(0, Math.min(1, x + (key === 'arrowup' ? 0.05 : -0.05))))
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', keyboard, true)
    return () => window.removeEventListener('keydown', keyboard, true)
  }, [source, iframe, end, resume, sub, wake, fullscreen, toggle, back, seek])
  useEffect(() => {
    if (!end || !next || !prefs.autoplay) return
    const timer = setTimeout(() => switchTo(id, ep + 1), 10000)
    return () => clearTimeout(timer)
  }, [end, next, prefs.autoplay, id, ep, switchTo])
  useEffect(() => {
    if (end || unavailable || resume)
      player.current?.querySelector<HTMLElement>('.play-message [data-default]')?.focus({ preventScroll: true })
  }, [end, unavailable, resume])
  if (!show)
    return (
      <main className="player">
        {isError ? (
          <Problem message={t('failedLoad')} retry={() => refetch()} />
        ) : (
          <LoaderCircle className="spinner" />
        )}
        <IconButton label={t('back')} onClick={back}>
          <ArrowLeft />
        </IconButton>
      </main>
    )
  const item = data?.episodes.get(ep)
  const scene = source?.chapters.find((c) => c.start <= time && c.end > time)
  const playerStyle = {
    '--played': (time / Math.max(1, length)) * 100 + '%',
    '--buffered': (buffered / Math.max(1, length)) * 100 + '%',
  } as CSSProperties
  const controlsHidden = hidden && !!working && (!paused || iframe) && !shelf && !end && !resume && !unavailable
  const info = () => go(`anime/${show.id}`, true)
  return (
    <main
      ref={player}
      className={`player ${controlsHidden ? 'chrome-hidden' : ''}`}
      style={playerStyle}
      onPointerMove={wake}
      onFocus={wake}
      onClick={wake}
    >
      {(!working || end || resume) && <Backdrop show={show} />}
      {source &&
        !resume &&
        (iframe ? (
          <Frame key={source.name} source={source} ready={ready} fail={fail} />
        ) : (
          <video
            ref={video}
            tabIndex={-1}
            playsInline
            preload="metadata"
            poster={item?.thumbnail || banner(show)}
            onClick={toggle}
            onDoubleClick={() => fullscreen()}
            onPlay={() => {
              setPaused(false)
              wake()
            }}
            onPause={() => setPaused(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget
              setTime(v.currentTime)
              const duration = v.duration
              if (Number.isFinite(duration) && duration > 0) {
                setLength(duration)
                if (v.buffered.length) buffer(v.buffered.end(v.buffered.length - 1))
                if (v.currentTime > 1 && !v.ended) {
                  const pos = useLibrary.getState().history[id]?.positions[ep]
                  if (!pos || Math.abs(v.currentTime - pos.time) > 3)
                    useLibrary
                      .getState()
                      .record(show, ep, { time: v.currentTime, length: duration, finished: false }, total)
                }
              }
            }}
            onEnded={() => {
              setEnd(true)
              useLibrary.getState().record(show, ep, { time: length, length, finished: true }, total)
            }}
          />
        ))}
      {!iframe && !end && (
        <div
          className="caption-output"
          style={{
            bottom: `max(${prefs.style.position}%, ${controlsHidden ? '0px' : 'var(--chrome-height,0px)'})`,
          }}
        >
          {cue && <span style={captionCSS(prefs.style)}>{cue}</span>}
        </div>
      )}
      <div className="player-top">
        <IconButton label={t('back')} onClick={back}>
          <ArrowLeft />
        </IconButton>
        <div className="player-name">
          <strong>{title(show)}</strong>
          <span>
            {t('episode')} {ep}
            {item?.title ? ' · ' + item.title : ''}
          </span>
        </div>
        {!unavailable && <SourcePicker id={id} ep={ep} active={source?.name} status={active} choose={choose} />}
      </div>
      {resume ? (
        <div className="play-message">
          <h1>{title(show)}</h1>
          <div className="actions">
            <button
              className="control primary"
              data-default
              onClick={() => {
                start.current = position!.time
                ask(false)
              }}
            >
              <Play fill="currentColor" />
              {t('resume')} {clock(position!.time)}
            </button>
            <button className="control glass" onClick={() => ask(false)}>
              {t('startOver')}
            </button>
          </div>
        </div>
      ) : end ? (
        <motion.div
          className="play-message"
          initial={{ scale: 0.98, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          <h2>
            {next
              ? `${t('episode')} ${ep + 1} · ${data?.episodes.get(ep + 1)?.title || title(show)}`
              : t('finished')}
          </h2>
          <div className="actions">
            {next && (
              <button className="control primary" data-default onClick={() => switchTo(id, ep + 1)}>
                <Play fill="currentColor" />
                {t('playNext')}
              </button>
            )}
            <button className="control glass" data-default={next ? undefined : 'true'} onClick={info}>
              {t('details')}
            </button>
          </div>
        </motion.div>
      ) : unavailable ? (
        <div className="play-message" role="alert">
          <CircleAlert className="error-icon" />
          <h2>{t('sourceError')}</h2>
          <p>
            {q.error
              ? `Miruro · ${q.error.message}`
              : `${t('attempted')}: ${list.map((x) => sourceName(x.name)).join(', ') || 'Miruro'} · ${t('unavailable')}`}
          </p>
          <div className="actions">
            <button className="control primary" data-default onClick={reload}>
              <RefreshCw />
              {t('retry')}
            </button>
            <SourcePicker id={id} ep={ep} status={active} button={t('sources')} choose={choose} />
          </div>
        </div>
      ) : !working && !iframe ? (
        <div className="player-wait">
          <LoaderCircle className="spinner" />
          <span>{source ? sourceName(source.name) : t('loading')}</span>
        </div>
      ) : null}
      {scene && working && !iframe && !end && (
        <button className="control glass skip" onClick={() => seek(scene.end)}>
          {t('skip')} {scene.label}
          <ChevronRight />
        </button>
      )}
      {!end && !resume && (
        <div className="player-bottom">
          {working && !iframe && (
            <div className="transport glass">
              <div className="scrubber">
                <span>{clock(time)}</span>
                <input
                  type="range"
                  aria-label="Seek"
                  min={0}
                  max={length || 1}
                  value={time}
                  step={0.1}
                  onChange={(e) => seek(Number(e.target.value))}
                />
                <span>{clock(length)}</span>
              </div>
              <div className="transport-buttons">
                <IconButton label="Back 10 seconds" onClick={() => seek(time - 10)}>
                  <RotateCcw />
                  <small>10</small>
                </IconButton>
                <IconButton label={t(paused ? 'play' : 'pause')} onClick={toggle}>
                  {paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
                </IconButton>
                <IconButton label="Forward 10 seconds" onClick={() => seek(time + 10)}>
                  <RotateCw />
                  <small>10</small>
                </IconButton>
                <IconButton label={muted ? 'Unmute' : 'Mute'} onClick={() => mute(!muted)}>
                  {muted || !volume ? <VolumeX /> : volume < 0.5 ? <Volume1 /> : <Volume2 />}
                </IconButton>
                <input
                  className="volume"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  aria-label="Volume"
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    level(Number(e.target.value))
                    mute(false)
                  }}
                />
                <span className="flex-1" />
                <IconButton label={t('captions')} onClick={() => open('captions')}>
                  <Captions />
                </IconButton>
                <IconButton label={t('audio')} onClick={() => open('audio')}>
                  <Languages />
                </IconButton>
                <IconButton label={t('speed')} onClick={() => open('speed')}>
                  <Gauge />
                </IconButton>
                {document.pictureInPictureEnabled && (
                  <IconButton
                    label="Picture in picture"
                    onClick={() => {
                      if (document.pictureInPictureElement) void document.exitPictureInPicture()
                      else void video.current?.requestPictureInPicture().catch(() => {})
                    }}
                  >
                    <PictureInPicture2 />
                  </IconButton>
                )}
                <IconButton label="Fullscreen" onClick={() => fullscreen()}>
                  {full ? <Minimize /> : <Maximize />}
                </IconButton>
              </div>
            </div>
          )}
          {iframe && <span className="frame-note">{t('controlsNote')}</span>}
          <div className="player-menus">
            {(['info', 'episodes', 'chapters'] as const).map((x) => (
              <button className="control glass" key={x} onClick={() => open(x)}>
                {x === 'episodes' && <Layers />}
                {t(x)}
              </button>
            ))}
          </div>
        </div>
      )}
      {shelf && (
        <Dialog heading={t(shelf)} variant={shelf === 'episodes' ? 'player-shelf' : ''} close={close}>
          {shelf === 'episodes' ? (
            <EpisodeShelf show={show} ep={ep} change={switchTo} />
          ) : (
            <ScrollBox>
              {shelf === 'info' && (
                <div className="about">
                  <h2>{title(show)}</h2>
                  <Meta show={show} />
                  <p>{text(show.description)}</p>
                  <button className="control primary" onClick={info}>
                    {t('details')}
                  </button>
                </div>
              )}
              {shelf === 'chapters' &&
                (source?.chapters.length && !iframe ? (
                  source.chapters.map((c) => (
                    <button
                      key={c.start}
                      className="choice"
                      onClick={() => {
                        seek(c.start)
                        close()
                      }}
                    >
                      {c.label} <span>{clock(c.start)}</span>
                    </button>
                  ))
                ) : (
                  <p className="about">{t('noChapters')}</p>
                ))}
              {shelf === 'captions' &&
                (source?.subtitles.length ? (
                  <>
                    {[{ label: t('off'), language: '' }, ...source.subtitles].map((s, i) => (
                      <button
                        data-current={sub === i - 1}
                        key={i}
                        className="choice"
                        onClick={() => {
                          setSub(i - 1)
                          prefs.set({ subtitles: i > 0 })
                          close()
                        }}
                      >
                        {s.label || s.language}
                        {sub === i - 1 && <Check />}
                      </button>
                    ))}
                  </>
                ) : (
                  <p className="about">{t('noSubs')}</p>
                ))}
              {shelf === 'audio' &&
                tracks.map((x) => (
                  <button
                    className="choice"
                    data-current={x.value === prefs.track}
                    key={x.value}
                    onClick={() => choose(x.value, '')}
                  >
                    {x.label}
                    {prefs.track === x.value && <Check />}
                  </button>
                ))}
              {shelf === 'speed' &&
                [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((x) => (
                  <button
                    className="choice"
                    data-current={x === prefs.speed}
                    key={x}
                    onClick={() => {
                      prefs.set({ speed: x })
                      open('')
                    }}
                  >
                    {x}×{prefs.speed === x && <Check />}
                  </button>
                ))}
            </ScrollBox>
          )}
        </Dialog>
      )}
    </main>
  )
}
