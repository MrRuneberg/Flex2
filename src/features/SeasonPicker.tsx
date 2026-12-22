import { useText } from '../lib/locale'
import { Picker } from '../shared/Controls'
import type { Show } from '../lib/catalog'

export function SeasonPicker({
  id,
  seasons,
  change,
}: {
  id: number
  seasons: Show[]
  change: (s: number) => void
}) {
  const { t } = useText()
  return (
    <Picker
      plain
      label={t('season')}
      value={String(id)}
      choices={seasons.map((s, i) => ({ value: String(s.id), label: `${t('season')} ${i + 1}` }))}
      change={(v) => change(Number(v))}
    />
  )
}
