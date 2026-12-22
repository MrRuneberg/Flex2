import type { CSSProperties } from 'react'
import type { Captions } from './store'
export const colors: Record<string, string> = {
  White: 'var(--white)',
  Yellow: 'var(--star)',
  Black: 'var(--black)',
  Blue: 'var(--blue)',
  Cyan: 'var(--cyan)',
  Green: 'var(--green)',
}
export const fonts: Record<string, string> = {
  Inter: 'var(--body-font)',
  Dyslexic: 'OpenDyslexic, var(--body-font)',
  Serif: 'Georgia, serif',
  Monospace: 'ui-monospace, monospace',
}
export function captionCSS(c: Captions): CSSProperties {
  return {
    fontFamily: fonts[c.font],
    color: colors[c.color],
    backgroundColor: `color-mix(in srgb, ${colors[c.background]} ${c.opacity}%, transparent)`,
    fontSize: `${c.size}%`,
    textShadow:
      c.edge === 'Shadow' ? 'var(--caption-shadow)' : c.edge === 'Outline' ? 'var(--caption-outline)' : 'none',
  }
}
