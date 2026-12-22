import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type ComponentProps,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronDown, CircleAlert, Info, Play, Plus, RefreshCw, Star, X } from 'lucide-react'
import { banner, poster, text, title, type Show } from '../lib/catalog'
import { useLibrary } from '../lib/store'
import { useNavigation, moveFocus } from '../lib/focus'
import { useText } from '../lib/locale'

export function Logo() {
  return (
    <svg viewBox="0 0 40 36" aria-hidden="true" fill="currentColor">
      <path d="M10 1H40L36.8 9.2H6.85L10 1Zm-5 13H30L26.9 22H12.35L7.5 35H-1.9L5 14Z" transform="translate(1)" />
    </svg>
  )
}
export function IconButton({
  label,
  className = '',
  children,
  ...p
}: ComponentProps<'button'> & { label: string }) {
  return (
    <button aria-label={label} title={label} className={'control icon glass ' + className} {...p}>
      {children}
    </button>
  )
}
export function Save({
  show,
  small = false,
  autoHide = false,
}: {
  show: Show
  small?: boolean
  autoHide?: boolean
}) {
  const { t } = useText()
  const saved = useLibrary((s) => s.saved.some((x) => x.id === show.id))
  const toggle = useLibrary((s) => s.toggle)
  const label = t(saved ? 'remove' : 'save')
  return (
    <button
      aria-pressed={saved}
      aria-label={`${label}: ${title(show)}`}
      title={label}
      tabIndex={autoHide ? -1 : 0}
      data-skip-spatial={autoHide ? 'true' : undefined}
      className={`control icon glass save ${saved ? 'is-saved' : ''} ${small ? 'save-small' : ''}`}
      onClick={(e) => {
        e.stopPropagation()
        toggle(show)
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={String(saved)}
          initial={{ scale: 0.8, opacity: 0, rotate: -30 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ duration: 0.22 }}
        >
          {saved ? <Check /> : <Plus />}
        </motion.span>
      </AnimatePresence>
    </button>
  )
}
export function PlayAction({
  show,
  primary = false,
  episode,
}: {
  show: Show
  primary?: boolean
  episode?: number
}) {
  const { t } = useText()
  const { go } = useNavigation()
  const next = useLibrary((s) => s.history[show.id]?.episode)
  return (
    <button
      data-default={primary ? 'true' : undefined}
      data-focus={primary ? 'play' : undefined}
      className="control primary play-action"
      disabled={show.status === 'NOT_YET_RELEASED'}
      onClick={() => go(`watch/${show.id}/${episode || next || 1}`)}
    >
      <Play fill="currentColor" strokeWidth={1.3} />
      {t('play')}
    </button>
  )
}
export function Actions({ show, primary = false }: { show: Show; primary?: boolean }) {
  const { t } = useText()
  const { go } = useNavigation()
  return (
    <div className="actions" data-group="actions">
      <PlayAction show={show} primary={primary} />
      <button
        className="control glass secondary"
        data-focus={primary ? 'more' : undefined}
        onClick={() => go('anime/' + show.id)}
      >
        <Info />
        {t('moreInfo')}
      </button>
      <Save show={show} />
    </div>
  )
}
export function Score({ score }: { score?: number | null }) {
  const { locale } = useText()
  return score ? (
    <span className="score">
      <Star fill="currentColor" strokeWidth={1.2} />
      {(score / 10).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
    </span>
  ) : null
}
export function Meta({
  show: s,
  detail = false,
  compact = false,
}: {
  show: Show
  detail?: boolean
  compact?: boolean
}) {
  const { episodes, duration } = useText()
  const bits = [
    s.startDate?.year,
    detail ? s.format?.replace('_', ' ') : null,
    episodes(s.episodes),
    detail || s.episodes === 1 ? duration(s.duration) : null,
    detail && s.status
      ? (
          {
            FINISHED: 'Finished',
            RELEASING: 'Airing',
            NOT_YET_RELEASED: 'Upcoming',
            CANCELLED: 'Cancelled',
            HIATUS: 'On hiatus',
          } as Record<string, string>
        )[s.status]
      : null,
  ].filter(Boolean)
  return (
    <div className={`meta ${detail ? 'full-meta' : ''}`}>
      <Score score={s.averageScore} />
      {bits.map((v, i) => (
        <span key={i}>{v}</span>
      ))}
      {!compact && !detail && !!s.genres?.length && (
        <span>
          {s.genres.slice(0, 2).join(', ')}
          {s.genres[2] && <span className="extra-genre">, {s.genres[2]}</span>}
        </span>
      )}
    </div>
  )
}
export function Synopsis({ show }: { show: Show }) {
  const { t } = useText()
  const raw = text(show.description)
  const [open, setOpen] = useState(false)
  const [size, setSize] = useState({ short: 0, long: 0 })
  const ref = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const n = ref.current
    if (!n) return
    const read = () => {
      const line = parseFloat(getComputedStyle(n).lineHeight)
      setSize({ short: Math.ceil(3 * line), long: n.scrollHeight })
    }
    const ro = new ResizeObserver(read)
    ro.observe(n)
    read()
    return () => ro.disconnect()
  }, [raw])
  if (!raw) return null
  const overflow = size.long > size.short + 1
  return (
    <div className={'synopsis ' + (open ? 'expanded' : '')}>
      <motion.div
        initial={false}
        animate={{ height: !overflow ? 'auto' : open ? size.long : size.short }}
        transition={{ type: 'spring', bounce: 0, duration: 0.32 }}
      >
        <p ref={ref}>{raw}</p>
      </motion.div>
      {overflow && (
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('less') : t('more')}
        </button>
      )}
    </div>
  )
}
export function Art({
  src,
  alt = '',
  backup,
  wide = false,
  eager = false,
  round = false,
  className = '',
}: {
  src?: string | null
  alt?: string
  backup?: string
  wide?: boolean
  eager?: boolean
  round?: boolean
  className?: string
}) {
  const [broken, setBroken] = useState('')
  const url = broken === src ? backup : src || backup
  const [failed, setFailed] = useState('')
  const initials = alt
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
  if (!url || failed === url)
    return (
      <span aria-label={alt} className={`art initials ${className}`}>
        {initials}
      </span>
    )
  return (
    <img
      src={url}
      alt={alt}
      draggable={false}
      width={wide ? 720 : round ? 180 : 400}
      height={wide ? 405 : round ? 180 : 600}
      className={`art ${className}`}
      decoding="async"
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      onError={() => {
        if (url === src && backup && src !== backup) setBroken(url)
        else setFailed(url)
      }}
    />
  )
}
export function Backdrop({ show, home = false }: { show: Show; home?: boolean }) {
  const src = show.id === 113415 ? '/art/hero.webp' : banner(show) || poster(show)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!home) return
    const parallax = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        ref.current?.style.setProperty('--parallax', `${(e.clientX / innerWidth - 0.5) * 10}px`)
    }
    window.addEventListener('pointermove', parallax)
    return () => window.removeEventListener('pointermove', parallax)
  }, [home])
  const style = {
    '--natural-w': natural.w ? `${natural.w}px` : '100%',
    '--natural-h': natural.h ? `${natural.h}px` : '100%',
    '--background': src ? `url("${src}")` : 'none',
  } as CSSProperties
  return (
    <div
      ref={ref}
      className={`backdrop art-${show.id} ${!banner(show) ? 'no-banner' : ''}`}
      style={style}
      aria-hidden="true"
    >
      <div className="art-wash" />
      {src && (
        <img
          src={src}
          alt=""
          width="1900"
          height="400"
          loading="eager"
          fetchPriority="high"
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={(e) => {
            const backup = poster(show)
            if (backup && e.currentTarget.getAttribute('src') !== backup) e.currentTarget.src = backup
          }}
        />
      )}
      <div className="billboard-shade" />
    </div>
  )
}
export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  const { t } = useText()
  return (
    <div className="problem">
      <CircleAlert />
      <p>{message}</p>
      {retry && (
        <button className="control glass" onClick={retry}>
          <RefreshCw />
          {t('retry')}
        </button>
      )}
    </div>
  )
}
export function ScrollBox({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const n = ref.current!,
      bar = track.current!
    const update = () => {
      const h = n.clientHeight / Math.max(n.scrollHeight, 1)
      bar.style.opacity = h >= 0.999 ? '0' : '1'
      bar.style.height = `${Math.max(0.06, h) * 100}%`
      bar.style.top = `${(n.scrollTop / Math.max(1, n.scrollHeight - n.clientHeight)) * (1 - Math.max(0.06, h)) * 100}%`
    }
    const obs = new ResizeObserver(update)
    obs.observe(n)
    if (n.firstElementChild) obs.observe(n.firstElementChild)
    n.addEventListener('scroll', update)
    return () => {
      obs.disconnect()
      n.removeEventListener('scroll', update)
    }
  }, [])
  return (
    <div className={'scroll-shell ' + className}>
      <div ref={ref} data-scroll className="scroll-box">
        <div>{children}</div>
      </div>
      <div aria-hidden className="scroll-line">
        <i ref={track} />
      </div>
    </div>
  )
}
export function Dialog({
  children,
  close,
  heading,
  variant = '',
  anchor,
  showClose = true,
}: {
  children: ReactNode
  close: () => void
  heading: string
  variant?: string
  anchor?: RefObject<HTMLElement>
  showClose?: boolean
}) {
  const { t } = useText()
  const ref = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const phone = matchMedia('(max-width: 599px)').matches
  useLayoutEffect(() => {
    const modal = ref.current!,
      panel = body.current!,
      before = document.activeElement as HTMLElement
    modal.showModal()
    const adjust = () => {
      if (!anchor?.current || innerWidth < 600) {
        panel.style.removeProperty('left')
        panel.style.removeProperty('top')
        return
      }
      const r = anchor.current.getBoundingClientRect()
      const h = panel.offsetHeight
      const gap = 10,
        pad = 16
      panel.style.left =
        Math.max(pad, Math.min(innerWidth - panel.offsetWidth - pad, r.right - panel.offsetWidth)) + 'px'
      panel.style.top =
        Math.max(
          pad,
          Math.min(
            innerHeight - h - pad,
            r.bottom + h + gap <= innerHeight - pad ? r.bottom + gap : r.top - h - gap
          )
        ) + 'px'
    }
    adjust()
    const observer = new ResizeObserver(adjust)
    observer.observe(panel)
    window.addEventListener('resize', adjust)
    const focus =
      modal.querySelector<HTMLElement>('[data-autofocus],[aria-selected=true], [data-current=true]') ||
      modal.querySelector<HTMLElement>('.dialog-content button:not(:disabled)')
    if (focus) moveFocus(focus)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', adjust)
      modal.close()
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [anchor])
  const sheet = (phone || variant.includes('shelf')) && !variant.includes('trailer')
  return createPortal(
    <dialog
      ref={ref}
      aria-label={heading}
      className={`dialog ${anchor ? 'anchored' : ''} ${variant}`}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <motion.div
        ref={body}
        className="panel glass"
        initial={{ opacity: 0, scale: reduce ? 1 : 0.98, y: sheet && !reduce ? 36 : 0 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, y: sheet && !reduce ? 16 : 0 }}
        transition={reduce ? { duration: 0.12 } : { type: 'spring', bounce: 0, duration: 0.32 }}
        drag={sheet ? 'y' : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.65 }}
        onDragEnd={(_, v) => {
          if (v.offset.y > 92 || v.velocity.y > 640) close()
        }}
      >
        {sheet && <div className="handle" />}
        {showClose && (
          <div className="dialog-head">
            <h2>{heading}</h2>
            <IconButton label={t('close')} onClick={close}>
              <X />
            </IconButton>
          </div>
        )}
        <div className="dialog-content">{children}</div>
      </motion.div>
    </dialog>,
    document.body
  )
}
export type Choice = { label: string; value: string }
export function Picker({
  value,
  choices,
  change,
  label,
  plain = false,
  icon,
}: {
  value: string
  choices: Choice[]
  change: (v: string) => void
  label: string
  plain?: boolean
  icon?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const selected = choices.find((c) => c.value === value)
  return (
    <>
      <button
        className={`${plain ? 'picker-plain' : 'control glass'} picker-trigger`}
        aria-label={`${label}: ${selected?.label || label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        ref={ref}
        onClick={() => setOpen(!open)}
      >
        {icon}
        {selected?.label || label}
        <ChevronDown />
      </button>
      {open && (
        <Dialog
          heading={label}
          close={() => setOpen(false)}
          anchor={ref}
          showClose={matchMedia('(max-width:599px)').matches}
          variant="chooser"
        >
          <ScrollBox>
            <div role="listbox" aria-label={label}>
              {choices.map((item) => (
                <button
                  role="option"
                  key={item.value}
                  aria-selected={value === item.value}
                  onClick={() => {
                    setOpen(false)
                    change(item.value)
                    requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }))
                  }}
                  className="choice"
                >
                  {item.label}
                  {value === item.value && <Check />}
                </button>
              ))}
            </div>
          </ScrollBox>
        </Dialog>
      )}
    </>
  )
}
