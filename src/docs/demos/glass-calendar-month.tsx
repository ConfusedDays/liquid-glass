import { GlassCalendar } from '@/components/liquid-glass/glass-calendar'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const inDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return iso(d)
}

// The month open from the start, with booked days that stay focusable but can't be
// chosen. The chevron folds it back to the week holding the chosen day.
export default function Demo() {
  return (
    <div className="flex h-[30rem] w-full max-w-xl items-center justify-center">
      <GlassCalendar
        aria-label="Day"
        defaultView="month"
        defaultValue={inDays(2)}
        unavailable={[{ from: inDays(5), to: inDays(7) }]}
        markers={{ [inDays(2)]: 'info', [inDays(10)]: [{ tone: 'success', label: 'Release' }] }}
      />
    </div>
  )
}
