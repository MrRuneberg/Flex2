import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  CircleCheck,
  CircleX,
  Cloud,
  Cog,
  Hexagon,
  Bird,
  LoaderCircle,
  Rabbit,
  Server,
  SlidersHorizontal,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { config, loadMiruro, providers, runtime, sourceName, tracks, type Track } from '../lib/miruro'
import { useText } from '../lib/locale'
import { usePrefs } from '../lib/store'
import { Dialog, ScrollBox } from '../shared/Controls'

const icons: Record<string, LucideIcon> = {
  sun: Sun,
  bee: Hexagon,
  hop: Rabbit,
  kiwi: Bird,
  knob: SlidersHorizontal,
  bun: Cloud,
  cog: Cog,
}
export type Status = Record<string, string>
export function SourcePicker({
  id,
  ep,
  status = {},
  choose,
  active,
  button,
}: {
  id: number
  ep: number
  status?: Status
  choose?: (track: Track, provider: string) => void
  active?: string
  button?: ReactNode
}) {
  const { t } = useText()
  const pref = usePrefs()
  const [open, setOpen] = useState(false)
  const [track, change] = useState(pref.track)
  const ref = useRef<HTMLButtonElement>(null)
  const q = useQuery({
    queryKey: ['sources', id, ep],
    queryFn: ({ signal }) => loadMiruro(id, ep, signal),
    enabled: open,
    staleTime: config.ttl,
    retry: false,
  })
  const list = q.data ? providers(q.data.sources, track).map((x) => x.name) : runtime
  const select = (name: string) => {
    setOpen(false)
    if (choose) choose(track, name)
    else pref.set({ track, provider: name })
  }
  const current = open && track !== pref.track ? '' : active || pref.provider
  return (
    <>
      <button
        className="control glass source-trigger"
        ref={ref}
        aria-expanded={open}
        onClick={() => {
          change(pref.track)
          setOpen(true)
        }}
        aria-label={`${t('sources')}: ${sourceName(current) || t('automatic')}`}
      >
        <Server />
        {button || sourceName(current) || t('automatic')}
        <ChevronDown />
      </button>
      {open && (
        <Dialog variant="source-picker" anchor={ref} close={() => setOpen(false)} heading={t('sources')}>
          <div className="segmented">
            {tracks.map((a) => (
              <button key={a.value} aria-pressed={a.value === track} onClick={() => change(a.value)}>
                {a.label}
              </button>
            ))}
          </div>
          <ScrollBox>
            <button className="choice" onClick={() => select('')}>
              {t('automatic')}
              {!current && <Check />}
            </button>
            {(list.length ? list : runtime).map((name) => {
              const Icon = icons[name] || Server
              const state =
                (track === pref.track && status[name]) ||
                (q.isPending ? 'loading' : q.error?.message || (!list.length ? t('unavailable') : 'idle'))
              const failed = !['loading', 'ready', 'idle'].includes(state)
              return (
                <button
                  className={`choice provider ${failed ? 'failed' : state}`}
                  key={name}
                  aria-pressed={current === name}
                  onClick={() => select(name)}
                >
                  <span>
                    <Icon />
                    {sourceName(name)}
                  </span>
                  {state !== 'idle' && (
                    <span>
                      {state === 'loading' ? (
                        <LoaderCircle aria-label={t('loading')} className="spinner" />
                      ) : state === 'ready' ? (
                        <>
                          <CircleCheck />
                          {t('ready')}
                        </>
                      ) : (
                        <>
                          <CircleX />
                          {state}
                        </>
                      )}
                    </span>
                  )}
                </button>
              )
            })}
          </ScrollBox>
        </Dialog>
      )}
    </>
  )
}
