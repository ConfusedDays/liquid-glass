import { useId } from 'react'

import { GlassCalendar } from '@/components/liquid-glass/glass-calendar'

/** Words in the page's language (its `lang`), chosen by CSS so the first paint is already right. */
const Say = ({ en, tr }: { en: string; tr: string }) => (
  <>
    <span className="[&:lang(tr)]:hidden">{en}</span>
    <span className="hidden [&:lang(tr)]:inline">{tr}</span>
  </>
)

const bars = ['-left-10 top-8 w-40 bg-[#30d158]', '-right-10 top-28 w-48 bg-[#bf5af2]', '-left-10 top-48 w-52 bg-[#ffd60a]', '-right-10 top-68 w-36 bg-[#ff375f]']

// The month open from the start, with booked days that stay focusable but can't be chosen.
// The chevron folds it back to the week holding the chosen day. Flat bars lie behind the card.
export default function Demo() {
  const label = useId()
  return (
    <div className="flex h-[30rem] w-full max-w-xl flex-col items-center pt-14">
      <span id={label} className="sr-only">
        <Say en="Day" tr="Gün" />
      </span>
      <div className="relative max-w-full">
        {bars.map((bar) => (
          <span key={bar} aria-hidden className={`absolute h-12 rounded-full ${bar}`} />
        ))}
        <GlassCalendar
          aria-labelledby={label}
          defaultView="month"
          defaultValue="2026-12-23"
          today="2026-12-21"
          unavailable={[{ from: '2026-12-28', to: '2026-12-30' }]}
          markers={{ '2026-12-16': { tone: 'success', label: <Say en="Release" tr="Yayın" /> }, '2026-12-23': 'info' }}
        />
      </div>
    </div>
  )
}
