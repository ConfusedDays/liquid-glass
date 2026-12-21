import { useState } from 'react'

import { GlassCalendar } from '@/components/liquid-glass/glass-calendar'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const inDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return iso(d)
}
const lang = () => (typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined)

/** Words in the page's language (its `lang`), chosen by CSS so the first paint is already right. */
const Say = ({ en, tr }: { en: string; tr: string }) => (
  <>
    <span className="[&:lang(tr)]:hidden">{en}</span>
    <span className="hidden [&:lang(tr)]:inline">{tr}</span>
  </>
)

// A week strip first: the arrows step a week, the chevron opens the month in place,
// and the chosen day's pill travels across the grid. The dots are days with something
// on them. The line under it speaks the page's language.
export default function Demo() {
  const [day, setDay] = useState<string | null>(inDays(1))
  return (
    <div className="flex h-[30rem] w-full max-w-xl flex-col items-center justify-center gap-5">
      <span className="sr-only">
        <Say en="Day" tr="Gün" />
      </span>
      <GlassCalendar
        aria-label="Day"
        value={day}
        onValueChange={setDay}
        markers={{
          [inDays(1)]: [{ tone: 'info', label: 'Design review' }],
          [inDays(3)]: [{ tone: 'success', label: 'Release' }, { tone: 'warning', label: 'Deadline' }],
          [inDays(6)]: 'danger',
        }}
      />
      <p aria-live="polite" className="h-5 text-sm text-neutral-500 tabular-nums dark:text-neutral-400">
        {day ? new Date(`${day}T12:00:00`).toLocaleDateString(lang(), { weekday: 'long', month: 'long', day: 'numeric' }) : ''}
      </p>
    </div>
  )
}
