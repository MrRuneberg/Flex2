import { useCallback, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useText } from './locale'

const selectable = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),[data-focusable]'
document.addEventListener('keydown', () => document.documentElement.toggleAttribute('data-keyboard', true), true)
document.addEventListener('pointerdown', () => document.documentElement.removeAttribute('data-keyboard'), true)
document.addEventListener(
  'pointermove',
  (e) => {
    if (e.movementX || e.movementY) document.documentElement.removeAttribute('data-keyboard')
  },
  true
)
const memory = new Map<string, { top: number; rails: Record<string, number>; focus?: string }>()
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export function useNavigation() {
  const { locale } = useText()
  const nav = useNavigate()
  const location = useLocation()
  const go = useCallback(
    (to: string, replace = false) => {
      const run = () =>
        nav(`/${locale}/${to}`, { replace, state: { from: replace ? location.state?.from : location.pathname } })
      if (to.startsWith('anime/') && document.startViewTransition && !reduced()) {
        const origin = document.activeElement?.closest<HTMLElement>('.card')?.querySelector<HTMLElement>('.tile')
        if (origin) {
          const previous = document.querySelector<HTMLElement>('.detail-hero .backdrop')
          if (previous) previous.style.viewTransitionName = 'none'
          origin.style.viewTransitionName = 'flex-art'
        }
        const transition = document.startViewTransition(() => flushSync(run))
        void transition.finished.finally(() => {
          if (origin) origin.style.viewTransitionName = ''
        })
      } else run()
    },
    [nav, locale, location]
  )
  const back = useCallback(() => {
    if (location.state?.from) nav(-1)
    else nav(`/${locale}`, { replace: true })
  }, [nav, location, locale])
  return { go, back }
}
function inView(el: HTMLElement) {
  return !!el.getClientRects().length && !el.closest('[inert]') && getComputedStyle(el).visibility !== 'hidden'
}
export function moveFocus(el?: HTMLElement | null, scroll = true) {
  if (!el) return
  const group = el.closest('[data-roving]')
  if (group) {
    group.querySelectorAll<HTMLElement>('[data-item]').forEach((e) => (e.tabIndex = e === el ? 0 : -1))
  }
  el.focus({ preventScroll: true })
  if (!scroll) return
  const behavior = reduced() ? 'instant' : 'smooth'
  const rail = el.closest<HTMLElement>('[data-rail]')
  const rect = el.getBoundingClientRect()
  if (rail) {
    const b = rail.getBoundingClientRect()
    const margin = parseFloat(getComputedStyle(rail).paddingInlineStart) || 16
    if (rect.left < b.left + margin || rect.right > b.right - margin)
      rail.scrollBy({
        left: rect.left < b.left + margin ? rect.left - b.left - margin : rect.right - b.right + margin,
        behavior,
      })
  }
  const area = el.closest<HTMLElement>('[data-scroll]')
  if (area) {
    const b = area.getBoundingClientRect()
    if (rect.top < b.top || rect.bottom > b.bottom)
      area.scrollBy({ top: rect.top - b.top - area.clientHeight / 2 + rect.height / 2, behavior })
    return
  }
  if (el.closest('dialog,.site-header,.bottom-tabs,.player')) return
  const safe = innerWidth >= 1920 ? 146 : innerWidth < 600 ? 84 : 98
  if (rect.top < safe || rect.bottom > innerHeight - (innerWidth < 600 ? 110 : 32)) {
    const before = window.scrollY
    const top = Math.max(0, before + rect.top - (innerHeight - rect.height) / 2)
    window.scrollTo({ top, behavior })
    // A focus-driven portal mount can cancel native smooth scrolling in Chromium.
    if (behavior === 'smooth')
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (document.activeElement === el && window.scrollY === before) window.scrollTo({ top, behavior })
        })
      )
  }
}
function arrows(e: KeyboardEvent) {
  if (
    e.defaultPrevented ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    !['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)
  )
    return
  const target = document.activeElement as HTMLElement
  const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
  if (!target || target.tagName === 'SELECT' || (target.tagName === 'INPUT' && horizontal)) return
  if (e.key === 'ArrowUp' && target.matches('.shelf-tile')) {
    e.preventDefault()
    moveFocus(target.closest('.shelf-body')?.querySelector('.picker-trigger'))
    return
  }
  const direction = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) || document
  const list = Array.from(root.querySelectorAll<HTMLElement>(selectable)).filter(
    (x) => inView(x) && !x.closest('[data-skip-spatial]')
  )
  if (!list.length) return
  if (!list.includes(target)) {
    moveFocus(list.find((x) => x.hasAttribute('data-default')) || list[0])
    e.preventDefault()
    return
  }
  const group = target.closest('[data-group],[data-roving]')
  const from = target.getBoundingClientRect()
  const x = from.x + from.width / 2,
    y = from.y + from.height / 2
  let best = Infinity,
    choice: HTMLElement | undefined
  for (const el of list) {
    if (el === target) continue
    if (el.closest('.peek-panel') && !target.closest('.peek-panel')) continue
    const r = el.getBoundingClientRect()
    const dx = r.x + r.width / 2 - x,
      dy = r.y + r.height / 2 - y
    const primary = direction * (horizontal ? dx : dy)
    if (primary <= 3) continue
    if (!horizontal && (r.right < 1 || r.left >= innerWidth)) continue
    if (!horizontal && group?.hasAttribute('data-rail') && group.contains(el)) continue
    const cross = Math.abs(horizontal ? dy : dx)
    const distance = primary + cross * 2.5 + (horizontal && group && !group.contains(el) ? innerWidth : 0)
    if (distance < best) {
      best = distance
      choice = el
    }
  }
  if (choice) {
    e.preventDefault()
    moveFocus(choice)
  }
}
export function useSpatial() {
  const location = useLocation()
  const action = useNavigationType()
  const last = useRef('')
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual'
    const state = action === 'POP' ? memory.get(location.key) : undefined
    const stay = action === 'REPLACE' && location.state?.stay
    const rails: Record<string, number> = { ...state?.rails }
    const record = (e: Event) => {
      const el = e.target as HTMLElement
      if (el?.dataset?.rail) rails[el.dataset.rail] = el.scrollLeft
    }
    last.current = state?.focus || ''
    if (!stay) window.scrollTo(0, state?.top || 0)
    function restore() {
      if (stay) return true
      if (state) {
        for (const rail of document.querySelectorAll<HTMLElement>('[data-rail]')) {
          const key = rail.dataset.rail || ''
          if (state.rails[key]) rail.scrollLeft = state.rails[key]
        }
      }
      const el =
        (state?.focus &&
          [...document.querySelectorAll<HTMLElement>(`[data-focus="${CSS.escape(state.focus)}"]`)].find(
            inView
          )) ||
        document.querySelector<HTMLElement>('main [data-default]:not(:disabled)')
      if (el) {
        moveFocus(el, false)
        if (state?.top) window.scrollTo(0, state.top)
        return true
      }
      return false
    }
    let observer: MutationObserver | undefined
    if (!restore()) {
      observer = new MutationObserver(() => {
        if (restore()) observer?.disconnect()
      })
      observer.observe(document.body, { childList: true, subtree: true })
    }
    const timer = setTimeout(() => observer?.disconnect(), 4000)
    const remember = (e: FocusEvent) => {
      const element = e.target as HTMLElement
      if (element.dataset.focus && !element.closest('dialog,.peek-panel')) last.current = element.dataset.focus
    }
    const hidden = () => document.documentElement.toggleAttribute('data-paused', document.hidden)
    document.addEventListener('scroll', record, true)
    document.addEventListener('visibilitychange', hidden)
    document.addEventListener('focusin', remember)
    window.addEventListener('keydown', arrows)
    return () => {
      observer?.disconnect()
      clearTimeout(timer)
      document.removeEventListener('scroll', record, true)
      memory.set(location.key, { top: window.scrollY, rails, focus: last.current })
      if (memory.size > 80) memory.delete([...memory.keys()][0])
      document.removeEventListener('focusin', remember)
      window.removeEventListener('keydown', arrows)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [location.key, location.state, action])
}
