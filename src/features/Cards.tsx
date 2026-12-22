import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { motion, useReducedMotion } from 'framer-motion'
import { BookmarkMinus, ChevronRight, Ellipsis, Info, Play, Sparkles, Trash2 } from 'lucide-react'
import { banner, poster, title, type Feed, type Show } from '../lib/catalog'
import { useLibrary } from '../lib/store'
import { useText } from '../lib/locale'
import { moveFocus, useNavigation } from '../lib/focus'
import { Actions, Art, Dialog, Meta, Problem, Save, Score, ScrollBox, Synopsis } from '../shared/Controls'

type Peek = { show: Show; anchor: HTMLElement; sheet: boolean }
const usePreview = create<{ value: Peek | null; set: (p: Peek | null) => void }>((set) => ({
  value: null,
  set: (value) => set({ value }),
}))
const hide = () => usePreview.getState().set(null)
function peek(show: Show, anchor: HTMLElement, touch = false) {
  const box = anchor.getBoundingClientRect()
  if (
    !touch &&
    (innerWidth < 700 || Math.max(box.left, innerWidth - box.right) < 330 || anchor.closest('dialog'))
  )
    return
  usePreview.getState().set({ show, anchor, sheet: touch })
}
function PreviewContents({ s }: { s: Show }) {
  return (
    <div className="preview-inner">
      <h2>{title(s)}</h2>
      <Meta show={s} compact />
      {s.genres?.length ? <p className="preview-genres">{s.genres.slice(0, 3).join(' · ')}</p> : null}
      <Synopsis show={s} />
      <Actions show={s} />
    </div>
  )
}
export function Preview() {
  const value = usePreview((s) => s.value)
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    if (!value || value.sheet) return
    const { anchor } = value
    const panel = ref.current!
    function align() {
      const r = anchor.getBoundingClientRect()
      const space = Math.max(innerWidth - r.right, r.left)
      panel.style.maxWidth = Math.max(280, space - 32) + 'px'
      const w = panel.offsetWidth,
        h = panel.offsetHeight
      const top = Math.min(innerHeight - h - 16, Math.max(16, r.y + (r.height - h) / 2))
      panel.style.top = top + 'px'
      panel.style.left =
        Math.max(
          16,
          Math.min(innerWidth - w - 16, innerWidth - r.right >= w + 27 ? r.right + 14 : r.left - w - 14)
        ) + 'px'
    }
    align()
    const ro = new ResizeObserver(align)
    ro.observe(panel)
    ro.observe(anchor)
    anchor.parentElement?.addEventListener('transitionend', align)
    const dismiss = (e: Event) => {
      const target = e.target as HTMLElement
      if (usePreview.getState().value !== value) return
      if (!anchor.parentElement?.contains(target) && !panel.contains(target)) hide()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (panel.contains(document.activeElement)) moveFocus(anchor, false)
        hide()
      }
      if (e.key === 'Tab' && !e.shiftKey && document.activeElement === anchor) {
        e.preventDefault()
        moveFocus(panel.querySelector('button'), false)
      }
      if ((e.key === 'MediaPlay' || e.key === 'MediaPlayPause') && document.activeElement === anchor) {
        e.preventDefault()
        panel.querySelector<HTMLButtonElement>('.play-action')?.click()
      }
    }
    const scroll = (e: Event) => {
      if (panel.contains(e.target as Node)) return
      if (document.documentElement.hasAttribute('data-keyboard') && document.activeElement === anchor) align()
      else hide()
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', hide)
    return () => {
      ro.disconnect()
      anchor.parentElement?.removeEventListener('transitionend', align)
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', hide)
    }
  }, [value])
  useEffect(() => () => hide(), [])
  if (!value) return null
  const { show, sheet } = value
  return sheet ? (
    <Dialog variant="preview-sheet" heading={title(show)} close={hide} showClose={false}>
      <ScrollBox>
        <PreviewContents s={show} />
      </ScrollBox>
    </Dialog>
  ) : (
    createPortal(
      <motion.div
        ref={ref}
        className="peek-panel glass"
        key={show.id}
        initial={{ scale: reduced ? 1 : 0.98, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.17 }}
        onMouseLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && value.anchor.parentElement?.contains(e.relatedTarget))) hide()
        }}
      >
        <ScrollBox>
          <PreviewContents s={show} />
        </ScrollBox>
      </motion.div>,
      document.body
    )
  )
}
export function Rail({ children, id, className = '' }: { children: ReactNode; id: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    const sync = () => {
      el.classList.toggle('rail-start', el.scrollLeft > 8)
      el.classList.toggle('rail-end', el.scrollWidth - el.scrollLeft > el.clientWidth + 8)
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    el.addEventListener('scroll', sync, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', sync)
    }
  }, [children])
  const drag = useRef<{ x: number; start: number; moved: boolean } | null>(null)
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || !e.buttons) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 8 || d.moved) {
      d.moved = true
      hide()
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.scrollLeft = d.start - dx
    }
  }
  return (
    <div
      className={'rail ' + className}
      ref={ref}
      data-rail={id}
      data-roving
      onPointerDown={(e) => {
        drag.current =
          e.pointerType === 'mouse' ? { x: e.clientX, start: e.currentTarget.scrollLeft, moved: false } : null
      }}
      onPointerMove={move}
      onClickCapture={(e) => {
        if (drag.current?.moved) {
          e.stopPropagation()
          e.preventDefault()
          drag.current = null
        }
      }}
    >
      {children}
    </div>
  )
}
function Highlight({ name, search }: { name: string; search?: string }) {
  if (!search) return name
  const words = search
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean)
  return (
    <>
      {name.split(new RegExp(`(${words.join('|')})`, 'gi')).map((v, i) => (i % 2 ? <mark key={i}>{v}</mark> : v))}
    </>
  )
}
export function Card({
  show: s,
  section,
  index,
  grid = false,
  feed,
  search,
}: {
  show: Show
  section: string
  index: number
  grid?: boolean
  feed?: Feed
  search?: string
}) {
  const { t, episodes, duration } = useText()
  const { go } = useNavigation()
  const history = useLibrary((state) => state.history[s.id])
  const saved = useLibrary((x) => x.saved.some((a) => a.id === s.id))
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLButtonElement>(null)
  const pointer = useRef('')
  const long = useRef(0)
  const next = feed === 'up-next' || section === 'up-next'
  const watch = feed === 'saved' || next
  const ep = history?.episode || 1
  const pos = history?.positions[ep]
  const label = title(s)
  const src = grid || next ? banner(s) || poster(s) : poster(s)
  const open = () => {
    hide()
    go('anime/' + s.id)
  }
  const start = () => {
    hide()
    go(`watch/${s.id}/${ep}`)
  }
  useEffect(() => () => clearTimeout(long.current), [])
  return (
    <article
      className={`card ${grid ? 'landscape' : ''} ${next ? 'upnext-card' : ''}`}
      onMouseLeave={(e) => {
        const p = usePreview.getState().value
        if (!p || p.sheet || !e.currentTarget.contains(p.anchor)) return
        const panel = document.querySelector('.peek-panel')
        if (e.relatedTarget instanceof Node && panel?.contains(e.relatedTarget)) return
        const x = e.clientX,
          y = e.clientY
        const b = panel?.getBoundingClientRect()
        if (b && x >= b.left - 24 && x <= b.right + 24 && y >= b.top && y <= b.bottom) return
        hide()
      }}
    >
      <div className="tile">
        <button
          className="card-art"
          aria-label={label}
          data-focus={`${section}-${s.id}`}
          data-item
          tabIndex={grid || search !== undefined || index === 0 ? 0 : -1}
          data-default={grid && index === 0 ? 'true' : undefined}
          onPointerEnter={(e) => {
            if (
              !e.buttons &&
              e.pointerType === 'mouse' &&
              !menu &&
              !document.documentElement.hasAttribute('data-keyboard')
            )
              peek(s, e.currentTarget)
          }}
          onFocus={(e) => {
            if (
              document.documentElement.hasAttribute('data-keyboard') &&
              e.currentTarget.matches(':focus-visible')
            )
              peek(s, e.currentTarget)
          }}
          onPointerDown={(e) => {
            pointer.current = e.pointerType
            const el = e.currentTarget
            if (e.pointerType === 'touch') long.current = window.setTimeout(() => peek(s, el, true), 440)
          }}
          onPointerCancel={() => clearTimeout(long.current)}
          onPointerUp={() => clearTimeout(long.current)}
          onPointerMove={(e) => {
            if (e.pointerType === 'touch' && (Math.abs(e.movementX) > 3 || Math.abs(e.movementY) > 3))
              clearTimeout(long.current)
          }}
          onClick={(e) => {
            if (e.detail !== 0 && pointer.current === 'touch') {
              peek(s, e.currentTarget, true)
              return
            }
            if (next) start()
            else open()
          }}
        >
          <Art
            src={src}
            alt={label}
            backup={grid ? poster(s) : s.coverImage?.large}
            eager={(section === 'trending' && index < 8) || (grid && index < 8)}
            wide={grid || next}
          />
          <span className="card-score">
            <Score score={s.averageScore} />
          </span>
          {section === 'new' && (
            <span className="new-tag">
              <Sparkles />
              {t('newLabel')}
            </span>
          )}
          {pos && watch && (
            <span className="watch-progress">
              <motion.i initial={false} animate={{ width: `${(100 * pos.time) / Math.max(pos.length, 1)}%` }} />
            </span>
          )}
        </button>
        <Save show={s} small autoHide />
      </div>
      {(grid || search !== undefined || next) && (
        <div className="card-label">
          <div>
            <button onClick={next ? start : open} tabIndex={-1} data-skip-spatial className="card-name">
              <Highlight name={label} search={search} />
            </button>
            {search === undefined && (
              <div className="card-meta">
                {[
                  watch
                    ? history
                      ? pos?.finished
                        ? t('finished')
                        : `${t('episode')} ${ep}`
                      : t('notStarted')
                    : episodes(s.episodes),
                  duration(s.duration),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
          {grid && (
            <button
              ref={menuRef}
              aria-haspopup="menu"
              aria-label={`${t('options')}: ${label}`}
              className="bare-icon"
              onClick={() => {
                hide()
                setMenu(true)
              }}
            >
              <Ellipsis />
            </button>
          )}
        </div>
      )}
      {feed === 'saved' && (
        <div className="saved-tools">
          <button className="control primary" onClick={start} disabled={s.status === 'NOT_YET_RELEASED'}>
            <Play fill="currentColor" />
            {t('play')}
          </button>
          <Save show={s} small />
        </div>
      )}
      {menu && (
        <Dialog
          heading={label}
          anchor={menuRef}
          close={() => setMenu(false)}
          variant="chooser"
          showClose={innerWidth < 600}
        >
          <ScrollBox>
            <div role="menu">
              <button className="choice" onClick={start} disabled={s.status === 'NOT_YET_RELEASED'}>
                {t('play')}
                <Play />
              </button>
              <button className="choice" onClick={open}>
                {t('moreInfo')}
                <Info />
              </button>
              <button
                className="choice"
                onClick={() => {
                  useLibrary.getState().toggle(s)
                  setMenu(false)
                }}
              >
                {t(saved ? 'remove' : 'save')}
                {saved ? <BookmarkMinus /> : <Sparkles />}
              </button>
              {!!history && (
                <button
                  className="choice destructive"
                  onClick={() => {
                    useLibrary.getState().remove(s.id)
                    setMenu(false)
                  }}
                >
                  {t('clearHistory')}
                  <Trash2 />
                </button>
              )}
            </div>
          </ScrollBox>
        </Dialog>
      )}
    </article>
  )
}
export function Row({
  label,
  list,
  path,
  loading,
  failed,
  retry,
  more,
}: {
  label: string
  list: Show[]
  path?: Feed
  loading?: boolean
  failed?: boolean
  retry?: () => void
  more?: () => void
}) {
  const { t } = useText()
  const { go } = useNavigation()
  if (!loading && !list.length && !failed) return null
  return (
    <section className="shelf">
      <div className="section-title">
        <h2>{label}</h2>
        {(path || more) && !!list.length && (
          <button onClick={() => (more ? more() : go(path!))} className="see-all">
            {t('seeAll')}
            <ChevronRight />
          </button>
        )}
      </div>
      {failed && !list.length ? (
        <Problem message={t('failedLoad')} retry={retry} />
      ) : (
        <Rail id={path || 'related'}>
          {loading
            ? Array.from({ length: 7 }, (_, i) => <div className="card skeleton" key={i} />)
            : list.map((s, i) => <Card key={s.id} section={path || 'related'} show={s} index={i} />)}
        </Rail>
      )}
    </section>
  )
}
