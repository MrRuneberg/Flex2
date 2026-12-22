import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { ArrowLeft, Bookmark, CalendarDays, House, LayoutGrid, Search, Settings as Gear } from 'lucide-react'
import { Home } from './pages/Home'
import { Grid } from './pages/Grid'
import { Details } from './pages/Details'
import { SearchPage } from './pages/Search'
import { Settings } from './features/Settings'
import { Preview } from './features/Cards'
import { LocaleContext, getLocale, isLocale, useText } from './lib/locale'
import { usePrefs } from './lib/store'
import { useNavigation, useSpatial } from './lib/focus'
import { IconButton, Logo } from './shared/Controls'

const Player = lazy(() => import('./pages/Player'))
const query = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 300_000, gcTime: 900_000, refetchOnWindowFocus: false } },
})
const tabs = [
  ['home', '', House],
  ['browse', 'browse', LayoutGrid],
  ['seasonal', 'seasonal', CalendarDays],
  ['saved', 'saved', Bookmark],
] as const

function Navigation({ phone = false }: { phone?: boolean }) {
  const { pathname } = useLocation()
  const { locale, t } = useText()
  const section = pathname.split('/')[2] || ''
  return (
    <nav
      aria-label={t('navigation')}
      className={`nav-strip glass ${phone ? 'bottom-tabs' : 'top-tabs'}`}
      data-group="tabs"
    >
      {tabs.map(([key, path, Icon]) => (
        <Link
          key={key}
          data-focus={`tab-${key}`}
          className="tab"
          aria-current={section === path ? 'page' : undefined}
          to={`/${locale}${path ? '/' + path : ''}`}
        >
          {section === path && (
            <motion.span
              className="selected-tab"
              layoutId={phone ? 'mobile-pill' : 'tab-pill'}
              transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
            />
          )}
          <Icon
            strokeWidth={2}
            fill={section === path && key === 'home' ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
          <span>{t(key)}</span>
        </Link>
      ))}
    </nav>
  )
}

function Header({ open }: { open: () => void }) {
  const { locale, t } = useText()
  const { go, back } = useNavigation()
  const { pathname } = useLocation()
  const searching = pathname.endsWith('/search')
  const detail = pathname.includes('/anime/')
  useEffect(() => {
    const paint = () =>
      document.documentElement.style.setProperty('--scrim-progress', String(Math.min(1, window.scrollY / 106)))
    paint()
    window.addEventListener('scroll', paint, { passive: true })
    return () => window.removeEventListener('scroll', paint)
  }, [])
  return (
    <>
      <header className="site-header">
        <div className="header-brand" data-group="brand">
          {detail && (
            <IconButton label={t('back')} onClick={back}>
              <ArrowLeft />
            </IconButton>
          )}
          <Link to={`/${locale}`} aria-label="Flex" className="wordmark" data-focus="brand">
            <Logo />
            Flex
          </Link>
        </div>
        <Navigation />
        <div className="header-tools" data-group="utility">
          <IconButton
            label={t('search')}
            data-focus="search-link"
            className={searching ? 'chosen' : ''}
            onClick={() => (searching ? back() : go('search'))}
          >
            <Search />
          </IconButton>
          <IconButton label={t('settings')} data-focus="settings" onClick={open}>
            <Gear />
          </IconButton>
        </div>
      </header>
      <Navigation phone />
    </>
  )
}

function Footer() {
  const { locale, t } = useText()
  return (
    <footer>
      <span>{t('footer')}</span>
      <div>
        <Link to={`/${locale}/recommended`}>{t('recommended')}</Link>
        <Link to={`/${locale}/trending`}>{t('trendingLately')}</Link>
      </div>
    </footer>
  )
}

function Shell() {
  const { pathname } = useLocation()
  const section = pathname.split('/')[2] || ''
  const player = section === 'watch'
  const [settings, setSettings] = useState(false)
  const { locale } = useText()
  const theme = usePrefs((s) => s.theme)
  const solid = usePrefs((s) => s.solid)
  const { go, back } = useNavigation()
  useSpatial()
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = locale
    root.dataset.theme = theme
    root.dataset.solid = String(solid)
    document.cookie = `flex-language=${locale}; Max-Age=31536000; Path=/; SameSite=Lax`
  }, [locale, theme, solid])
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || document.querySelector('dialog[open]') || player) return
      if (e.key === 'MediaPlay' || e.key === 'MediaPlayPause') {
        const active = document.activeElement as HTMLElement
        const play = active.matches('.episode-row,.play-action')
          ? active
          : document.querySelector<HTMLButtonElement>('.peek-panel .play-action,main .play-action')
        if (play) {
          e.preventDefault()
          play.click()
        }
      }
      if ((e.key === '/' || e.key === 'Search') && section !== 'search') {
        e.preventDefault()
        go('search')
      }
      if ((e.key === 'Escape' || e.key === 'GoBack') && section && !document.querySelector('.peek-panel')) {
        e.preventDefault()
        back()
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [go, back, section, player])
  return (
    <div
      className={`shell ${section === '' || section === 'anime' ? 'billboard-page' : ''} ${player ? 'theater' : ''}`}
    >
      {!player && <Header open={() => setSettings(true)} />}
      <Routes>
        <Route index element={<Home />} />
        {(['browse', 'seasonal', 'saved', 'trending', 'recommended', 'new', 'up-next'] as const).map((k) => (
          <Route key={k} path={k} element={<Grid key={k} feed={k} />} />
        ))}
        <Route path="search" element={<SearchPage />} />
        <Route path="anime/:id" element={<Details key={pathname} />} />
        <Route
          path="watch/:id/:episode"
          element={
            <Suspense fallback={<div className="player-loading skeleton" />}>
              <Player key={pathname} />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate replace to={`/${locale}`} />} />
      </Routes>
      {!player && (
        <>
          <Footer />
          <Preview key={pathname} />
          <AnimatePresence>{settings && <Settings close={() => setSettings(false)} />}</AnimatePresence>
        </>
      )}
    </div>
  )
}

function Localized() {
  const { locale } = useParams()
  const location = useLocation()
  if (!isLocale(locale))
    return (
      <Navigate
        to={`/${getLocale()}${location.pathname === '/' ? '' : location.pathname}${location.search}`}
        replace
      />
    )
  return (
    <LocaleContext.Provider value={locale}>
      <Shell />
    </LocaleContext.Provider>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={query}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to={'/' + getLocale()} replace />} />
            <Route path="/:locale/*" element={<Localized />} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
