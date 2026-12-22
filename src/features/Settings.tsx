import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Captions as CaptionIcon, Trash2 } from 'lucide-react'
import { useLibrary, usePrefs, type Captions } from '../lib/store'
import { useText } from '../lib/locale'
import { Dialog, Picker, ScrollBox, type Choice } from '../shared/Controls'
import { tracks } from '../lib/miruro'
import { captionCSS, colors, fonts } from '../lib/captions'
function Setting({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="setting">
      <span>{name}</span>
      {children}
    </div>
  )
}
function Toggle({ name, value, set }: { name: string; value: boolean; set: (b: boolean) => void }) {
  return (
    <button className="setting" role="switch" aria-checked={value} onClick={() => set(!value)}>
      <span>{name}</span>
      <span className="toggle">
        <i />
      </span>
    </button>
  )
}
function Select({
  name,
  value,
  change,
  items,
}: {
  name: string
  value: string
  change: (s: string) => void
  items: (string | Choice)[]
}) {
  return (
    <Setting name={name}>
      <Picker
        value={value}
        change={change}
        choices={items.map((i) => (typeof i === 'string' ? { label: i, value: i } : i))}
        label={name}
        plain
      />
    </Setting>
  )
}
function Slider({
  label,
  min,
  max,
  value,
  change,
}: {
  label: string
  min: number
  max: number
  value: number
  change: (val: number) => void
}) {
  return (
    <label className="style-slider">
      <span>
        {label}
        <b>{value}%</b>
      </span>
      <input
        aria-label={label}
        min={min}
        max={max}
        type="range"
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  )
}
function CaptionSettings() {
  const { t } = useText()
  const style = usePrefs((s) => s.style),
    set = usePrefs((s) => s.set)
  const update = (a: Partial<Captions>) => set({ style: { ...style, ...a } })
  return (
    <>
      <div className="caption-preview">
        <span style={{ bottom: style.position + '%' }}>
          <span style={captionCSS(style)}>{t('sample')}</span>
        </span>
      </div>
      <Slider min={60} max={180} label={t('size')} value={style.size} change={(size) => update({ size })} />
      <Select
        name={t('family')}
        items={Object.keys(fonts)}
        value={style.font}
        change={(font) => update({ font })}
      />
      <Select
        name={t('color')}
        items={Object.keys(colors)}
        value={style.color}
        change={(color) => update({ color })}
      />
      <Select
        name={t('background')}
        items={Object.keys(colors)}
        value={style.background}
        change={(background) => update({ background })}
      />
      <Slider
        min={0}
        max={100}
        label={t('opacity')}
        value={style.opacity}
        change={(opacity) => update({ opacity })}
      />
      <Select
        name={t('edge')}
        items={['None', 'Shadow', 'Outline']}
        value={style.edge}
        change={(edge) => update({ edge })}
      />
      <Slider
        min={2}
        max={75}
        label={t('position')}
        value={style.position}
        change={(position) => update({ position })}
      />
    </>
  )
}
export function Settings({ close }: { close: () => void }) {
  const { locale, t } = useText()
  const prefs = usePrefs()
  const { set } = prefs
  const [page, show] = useState<'settings' | 'captionStyle' | 'reset'>('settings')
  const loc = useLocation()
  const nav = useNavigate()
  const lang = (l: string) =>
    nav(loc.pathname.replace(/^\/[^/]+/, '/' + l) + loc.search, { replace: true, state: loc.state })
  return (
    <Dialog variant="settings" heading={t(page)} close={close}>
      <ScrollBox key={page}>
        {page !== 'settings' && (
          <button className="settings-back" onClick={() => show('settings')}>
            <ChevronLeft />
            {t('settings')}
          </button>
        )}
        {page === 'captionStyle' ? (
          <CaptionSettings />
        ) : page === 'reset' ? (
          <div className="confirm">
            <p>{t('resetHint')}</p>
            <div className="actions">
              <button className="control glass" onClick={() => show('settings')}>
                {t('cancel')}
              </button>
              <button
                className="control danger"
                onClick={() => {
                  prefs.reset()
                  useLibrary.getState().clear()
                  sessionStorage.removeItem('flex:slide')
                  lang('en')
                  close()
                }}
              >
                {t('removeAll')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3>{t('appearance')}</h3>
            <Select
              name={t('theme')}
              items={(['dark', 'light', 'system'] as const).map((v) => ({ value: v, label: t(v) }))}
              value={prefs.theme}
              change={(theme) => set({ theme })}
            />
            <Select
              name={t('language')}
              items={[
                { value: 'en', label: 'English' },
                { value: 'es', label: 'Español' },
                { value: 'ja', label: '日本語' },
              ]}
              value={locale}
              change={lang}
            />
            <Toggle name={t('solid')} value={prefs.solid} set={(solid) => set({ solid })} />
            <h3>{t('playback')}</h3>
            <Select
              name={t('track')}
              value={prefs.track}
              items={[...tracks]}
              change={(v) => set({ track: v as typeof prefs.track, provider: '' })}
            />
            <Select
              name={t('speed')}
              value={String(prefs.speed)}
              items={[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((x) => ({ value: String(x), label: x + '×' }))}
              change={(v) => set({ speed: Number(v) })}
            />
            <Toggle name={t('autoplay')} value={prefs.autoplay} set={(autoplay) => set({ autoplay })} />
            <Toggle name={t('captions')} value={prefs.subtitles} set={(subtitles) => set({ subtitles })} />
            <button className="setting" onClick={() => show('captionStyle')}>
              <span className="inline-flex items-center gap-2">
                <CaptionIcon />
                {t('captionStyle')}
              </span>
              <ChevronRight />
            </button>
            <button className="setting destructive" onClick={() => show('reset')}>
              <span>{t('reset')}</span>
              <Trash2 />
            </button>
          </>
        )}
      </ScrollBox>
    </Dialog>
  )
}
