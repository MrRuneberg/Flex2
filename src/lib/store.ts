import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Show } from './catalog'
import type { Track } from './miruro'

export type Captions = {
  font: string
  size: number
  color: string
  background: string
  opacity: number
  edge: string
  position: number
}
const defaults = {
  theme: 'dark',
  solid: false,
  track: 'sub' as Track,
  provider: '',
  speed: 1,
  autoplay: true,
  subtitles: true,
  style: {
    font: 'Inter',
    size: 100,
    color: 'White',
    background: 'Black',
    opacity: 55,
    edge: 'Shadow',
    position: 10,
  } as Captions,
}
type Preferences = typeof defaults
export const usePrefs = create<Preferences & { set: (val: Partial<Preferences>) => void; reset: () => void }>()(
  persist((set) => ({ ...defaults, set: (val) => set(val), reset: () => set(defaults) }), {
    name: 'flex:preferences',
    version: 1,
  })
)
export type Position = { time: number; length: number; finished: boolean }
export type History = { show: Show; episode: number; positions: Record<number, Position>; updated: number }
interface Library {
  saved: Show[]
  history: Record<number, History>
  toggle: (s: Show) => void
  record: (s: Show, episode: number, p: Position, total?: number) => void
  remove: (id: number) => void
  clear: () => void
}
export const useLibrary = create<Library>()(
  persist(
    (set) => ({
      saved: [],
      history: {},
      toggle: (s) =>
        set((state) => ({
          saved: state.saved.some((x) => x.id === s.id)
            ? state.saved.filter((x) => x.id !== s.id)
            : [s, ...state.saved],
        })),
      record: (s, ep, p, total) =>
        set((state) => ({
          history: {
            ...state.history,
            [s.id]: {
              show: s,
              episode: p.finished && ep < (total || s.episodes || ep) ? ep + 1 : ep,
              positions: { ...state.history[s.id]?.positions, [ep]: p },
              updated: Date.now(),
            },
          },
        })),
      remove: (id) =>
        set((state) => {
          const history = { ...state.history }
          delete history[id]
          return { history }
        }),
      clear: () => set({ saved: [], history: {} }),
    }),
    { name: 'flex:library', version: 1 }
  )
)
export function nextList(history: Record<number, History>) {
  return Object.values(history)
    .filter((h) => !h.positions[h.episode]?.finished)
    .sort((a, b) => b.updated - a.updated)
    .map((h) => h.show)
}
