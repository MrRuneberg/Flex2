import { createContext, useContext } from 'react'
import en from '../i18n/en.json'
import es from '../i18n/es.json'
import ja from '../i18n/ja.json'
const dictionaries = { en, es, ja }
export type Locale = keyof typeof dictionaries
export type Message = keyof typeof en
export const LocaleContext = createContext<Locale>('en')
export function isLocale(x?: string): x is Locale {
  return x === 'en' || x === 'ja' || x === 'es'
}
export function getLocale(): Locale {
  const code = document.cookie.match(/(?:^|; )flex-language=(\w+)/)?.[1]
  return isLocale(code) ? code : 'en'
}
export function useText() {
  const locale = useContext(LocaleContext)
  const d: Partial<typeof en> = dictionaries[locale]
  const t = (k: Message) => d[k] ?? en[k]
  const num = (n: number) => new Intl.NumberFormat(locale).format(n)
  const episodes = (n?: number | null) =>
    n
      ? locale === 'ja'
        ? `全${num(n)}話`
        : `${num(n)} ${t(n === 1 ? 'episode' : 'episodes').toLocaleLowerCase(locale)}`
      : ''
  const duration = (min?: number | null) =>
    min
      ? min < 60
        ? `${num(min)}${locale === 'ja' ? '分' : ' min'}`
        : `${num(Math.floor(min / 60))}${locale === 'ja' ? '時間' : 'h'}${min % 60 ? ` ${num(min % 60)}${locale === 'ja' ? '分' : 'm'}` : ''}`
      : ''
  const date = (stamp?: number) =>
    stamp
      ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(
          new Date(stamp * 1000)
        )
      : ''
  return { locale, t, episodes, duration, date, num }
}
export function clock(seconds: number) {
  const n = Math.max(0, Math.floor(seconds || 0))
  return [Math.floor(n / 3600) || null, Math.floor(n / 60) % 60, n % 60]
    .filter((n) => n != null)
    .map((a, i) => String(a).padStart(i ? 2 : 1, '0'))
    .join(':')
}
