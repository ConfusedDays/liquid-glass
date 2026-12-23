import { useId, useState } from 'react'

import { GlassCalendar } from '@/components/liquid-glass/glass-calendar'

/** Words in the page's language (its `lang`), chosen by CSS so the first paint is already right. */
const Say = ({ en, tr }: { en: string; tr: string }) => (
  <>
    <span className="[&:lang(tr)]:hidden">{en}</span>
    <span className="hidden [&:lang(tr)]:inline">{tr}</span>
  </>
)

/** The chosen day in words. */
const inWords = (iso: string, lang: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })

// A week strip first: the arrows step a week, the chevron opens the month around it, and the
// chosen day's pill travels across the grid. The dots are days with something on them. Two flat
// circles lie behind the card, for its frost and its rim. (The dates are fixed so that the page
// is the same wherever it is built; leave `today` out and the ring marks today.)
export default function Demo() {
  const label = useId()
  const [day, setDay] = useState<string | null>('2026-12-23')
  return (
    <div className="flex h-[30rem] w-full max-w-xl flex-col items-center gap-5 pt-10">
      <span id={label} className="sr-only">
        <Say en="Day" tr="Gün" />
      </span>
      <div className="relative max-w-full">
        <span aria-hidden className="absolute -top-9 -left-7 size-36 rounded-full bg-[#ff6b3d]" />
        <span aria-hidden className="absolute -right-7 top-4 size-36 rounded-full bg-[#0a84ff]" />
        <GlassCalendar
          aria-labelledby={label}
          value={day}
          onValueChange={setDay}
          today="2026-12-21"
          markers={{
            '2026-12-22': { tone: 'info', label: <Say en="Design review" tr="Tasarım değerlendirmesi" /> },
            '2026-12-24': [
              { tone: 'success', label: <Say en="Release" tr="Yayın" /> },
              { tone: 'warning', label: <Say en="Deadline" tr="Son teslim" /> },
            ],
            '2026-12-30': 'danger',
          }}
        />
      </div>
      <p aria-live="polite" className="relative mt-8 h-5 text-sm text-neutral-500 tabular-nums dark:text-neutral-400">
        {day && <Say en={inWords(day, 'en')} tr={inWords(day, 'tr')} />}
      </p>
    </div>
  )
}
