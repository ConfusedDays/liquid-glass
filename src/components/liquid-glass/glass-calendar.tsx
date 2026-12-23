'use client'

// GlassCalendar: a week strip that opens into a month, on a card of frosted glass.
//
//   <GlassCalendar aria-label="Day" defaultValue="2026-12-21" />
//   <GlassCalendar value={day} onValueChange={setDay} markers={{ '2026-12-25': 'danger' }} />
//
// Behaviour is UI SDK's Calendar: one tab stop, arrow keys, Page Up and Page Down,
// Home and End, locale month and weekday names, min and max, and unavailable dates.
// The kit draws the card, the small glass controls and the selection: one quiet pill
// that travels across the grid to the chosen day, down a row as readily as along one. The
// numbers it passes over turn to its other colour under it, so each stays readable.
// It starts as the week holding the chosen day (or today); the expand button opens the
// month around that week. Needs @ui-sdk/core and @ui-sdk/react. COPY VERBATIM. MIT.

import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  createCalendarController,
  type CalendarController,
  type DateMatchers,
} from '@ui-sdk/react/calendar'
import { addDays, clampDate, dateFormatter, firstDayOfWeek, formatDate, monthGrid, todayDate } from '@ui-sdk/react/date'
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'

import { getGlassEngine } from './engine'
import { GlassButton } from './glass-button'
import { GlassCard } from './glass-card'

export type GlassCalendarView = 'week' | 'month'
export type GlassCalendarTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'
export type GlassCalendarMarker = GlassCalendarTone | { tone?: GlassCalendarTone; color?: string; label?: ReactNode }

export type GlassCalendarProps = {
  /** The chosen day, an ISO date (`"2026-12-21"`), or `null`. Pass it to control the calendar. */
  value?: string | null
  /** The day it starts with when uncontrolled. Left out, no day is chosen and the week holds today. */
  defaultValue?: string | null
  onValueChange?: (value: string | null) => void
  /** A week strip or the whole month. Pass it to control the calendar. */
  view?: GlassCalendarView
  /** Which it starts as when uncontrolled. Default `week`. */
  defaultView?: GlassCalendarView
  onViewChange?: (view: GlassCalendarView) => void
  /** The month shown, like `"2026-12"`. Pass it to control the calendar. */
  month?: string
  defaultMonth?: string
  onMonthChange?: (month: string) => void
  /** The earliest and latest day that can be chosen (ISO dates). */
  min?: string
  max?: string
  /** Dates that can't be chosen, as in UI SDK's Calendar. They stay focusable. */
  unavailable?: DateMatchers
  disabled?: boolean
  readOnly?: boolean
  /** Pressing the chosen day again clears it. Default `false`. */
  deselectable?: boolean
  /** The language of the names and labels. Defaults to the page's. */
  locale?: string
  /** The first day of the week, 0 for Sunday. Defaults to the locale's. */
  weekStartsOn?: number
  /** Today's date (ISO), for the ring on today and the starting week. Defaults to today here. */
  today?: string
  timeZone?: string
  /** Status dots under a day, by ISO date: a tone, or up to three markers with a label each. */
  markers?: Record<string, GlassCalendarMarker | GlassCalendarMarker[]>
  /** UI SDK's controller (`createCalendarController()`), to set the day or month from elsewhere. */
  controller?: CalendarController
  /** Submits the chosen ISO date under this name. */
  name?: string
  /** Names the calendar, as does `aria-labelledby`: the id of an element that does. */
  'aria-label'?: string
  'aria-labelledby'?: string
  className?: string
}

const COPY = {
  en: { previousWeek: 'Previous week', nextWeek: 'Next week', previousMonth: 'Previous month', nextMonth: 'Next month', expand: 'Show the month', collapse: 'Show the week' },
  tr: { previousWeek: 'Önceki hafta', nextWeek: 'Sonraki hafta', previousMonth: 'Önceki ay', nextMonth: 'Sonraki ay', expand: 'Ayı göster', collapse: 'Haftayı göster' },
} as const

const TONES: Record<GlassCalendarTone, string> = {
  success: '#22c55e',
  warning: '#f59e0b',
  danger: '#ef4444',
  info: '#3b82f6',
  neutral: '#a3a3a3',
}

// One day cell, and the rows around it (px). A month is always six weeks tall, so it never
// changes height as it turns.
const CELL = 42
const HEADER = 36
const WEEKDAYS = 26
const PAD = 14
const WEEKS = 6
/** The card only ever grows down, by the five weeks that open: its picture of the page has room for them (and for the spring's overshoot). */
const SLACK = { y: CELL * (WEEKS - 1) + 24, fixedWidth: true }
/** The month opening and the pill travelling, two springs of mass 1: each goes 1 to 3% past its place and is at rest in about half a second. */
const SPRING = { open: { stiffness: 260, damping: 26 }, pill: { stiffness: 300, damping: 26 } }

type Spring = { x: number; v: number }

/** `dt` seconds of a spring towards `to`, in steps small enough for a late frame. Returns whether it still moves. */
function spring(s: Spring, to: number, dt: number, { stiffness, damping }: { stiffness: number; damping: number }, rest: number) {
  const steps = Math.max(1, Math.ceil(dt / 0.004))
  for (let i = 0; i < steps; i++) {
    s.v += ((to - s.x) * stiffness - s.v * damping) * (dt / steps)
    s.x += s.v * (dt / steps)
  }
  if (Math.abs(to - s.x) > rest || Math.abs(s.v) > rest * 20) return true
  s.x = to
  s.v = 0
  return false
}

/**
 * Runs a motion until it rests (`advance` says whether it still moves), on the engine's own
 * frame, before it draws: the card's glass then has the height the card has on that same frame.
 * Without the engine (no WebGL2: a plain frosted card) it runs on frames of its own.
 */
function onFrames(advance: (dt: number) => boolean) {
  let running = false
  let release: (() => void) | null = null
  let frame = 0
  let last = 0
  const tick = (now: number) => {
    const dt = Math.min(0.064, Math.max(0, (now - last) / 1000))
    last = now
    running = advance(dt)
    frame = running ? requestAnimationFrame(tick) : 0
  }
  return {
    run() {
      if (running) return
      running = true
      const engine = getGlassEngine()
      if (engine) release = engine.drive((dt) => (running = advance(Math.min(0.064, dt))))
      else {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    },
    stop() {
      running = false
      release?.()
      cancelAnimationFrame(frame)
    },
  }
}

/** Calls `change` whenever the page's language (`<html lang>`) changes: a site that switches language without a reload. */
const onPageLang = (change: () => void) => {
  const watch = new MutationObserver(change)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  return () => watch.disconnect()
}
const useLayout = typeof document === 'undefined' ? useEffect : useLayoutEffect
const monthOf = (iso: string) => iso.slice(0, 7)
/** The round face of a day, as wide as its column allows: a circle on a narrow phone too. */
const DAY = 'relative flex aspect-square w-full max-w-[42px] items-center justify-center'
const px = (value: number) => `${value.toFixed(2)}px`

const Chevron = ({ dir }: { dir: 'left' | 'right' | 'down' | 'up' }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={`size-4 ${dir === 'left' || dir === 'right' ? 'rtl:-scale-x-100' : ''}`}>
    <path d={dir === 'left' ? 'm14.5 5.5-6.5 6.5 6.5 6.5' : dir === 'right' ? 'm9.5 5.5 6.5 6.5-6.5 6.5' : dir === 'down' ? 'm5.5 9.5 6.5 6.5 6.5-6.5' : 'm5.5 14.5 6.5-6.5 6.5 6.5'} />
  </svg>
)

export function GlassCalendar({
  value,
  defaultValue = null,
  onValueChange,
  view,
  defaultView = 'week',
  onViewChange,
  month,
  defaultMonth,
  onMonthChange,
  min,
  max,
  unavailable,
  disabled,
  readOnly,
  deselectable,
  locale,
  weekStartsOn,
  today,
  timeZone,
  markers,
  controller,
  name,
  'aria-label': ariaLabel,
  'aria-labelledby': labelledBy,
  className = '',
}: GlassCalendarProps) {
  const [ownController] = useState(createCalendarController)
  const drive = controller ?? ownController
  const id = useId()
  // The names, in the page's language: English on the server and while hydrating, as UI SDK's are.
  const names = useSyncExternalStore(
    onPageLang,
    () => locale ?? (document.documentElement.lang || navigator.language),
    () => locale ?? 'en-US',
  )
  const copy = names.toLowerCase().startsWith('tr') ? COPY.tr : COPY.en
  const startsOn = weekStartsOn ?? firstDayOfWeek(names)

  const [ownValue, setOwnValue] = useState<string | null>(defaultValue)
  const chosen = value !== undefined ? value : ownValue
  const [ownView, setOwnView] = useState<GlassCalendarView>(defaultView)
  const shown = view ?? ownView
  /** The strip has come to rest: only its own week can be seen, read or reached. */
  const [folded, setFolded] = useState(shown === 'week')

  const within = (iso: string) => clampDate(iso, min ?? null, max ?? null)
  const todayIso = today ?? todayDate(timeZone)
  const [ownMonth, setOwnMonth] = useState(() => defaultMonth ?? monthOf(chosen ?? within(todayIso)))
  const shownMonth = month ?? ownMonth
  /** The day last reached: by focus, by a press, or by a step of the strip. */
  const [near, setNear] = useState<string | null>(null)
  // The strip is always a week of the month shown: the one holding the day last reached, else the
  // chosen day, else today (or the day nearest to it that can be chosen), else the first day of that month that can be chosen.
  const reachable = (iso: string | null): iso is string => iso !== null && monthOf(iso) === shownMonth && within(iso) === iso
  const anchor = [near, chosen, within(todayIso)].find(reachable) ?? within(`${shownMonth}-01`)
  const weeks = monthGrid(`${shownMonth}-01`, { weekStartsOn: startsOn, fixedWeeks: true })
  const row = Math.max(0, weeks.findIndex((week) => week.includes(anchor)))
  const week = weeks[row]
  const days = weeks.flat()
  const at = chosen === null ? -1 : days.indexOf(chosen)

  // A day chosen from outside (`value`, the controller, a form reset) turns the calendar to itself.
  const lastChosen = useRef(chosen)
  useLayout(() => {
    if (lastChosen.current === chosen) return
    lastChosen.current = chosen
    if (chosen === null) return
    setNear(chosen)
    if (monthOf(chosen) !== shownMonth) drive.setMonth(monthOf(chosen))
  }, [chosen])

  const atStart = !!min && (shown === 'month' ? shownMonth <= monthOf(min) : week[0] <= min)
  const atEnd = !!max && (shown === 'month' ? shownMonth >= monthOf(max) : week[6] >= max)

  // ── Motion: the month opens around its week, and the pill travels to its day ──
  // `open` goes from 0 (the week) to 1 (the month). The pill is drawn at its day plus an offset,
  // in columns and px, that springs to nothing: so it rides along with its row as the month opens.
  const root = useRef<HTMLDivElement>(null)
  const motion = useRef({ open: { x: shown === 'month' ? 1 : 0, v: 0 }, dx: { x: 0, v: 0 }, dy: { x: 0, v: 0 }, chosen, at, row })
  const target = useRef({ shown, at, row })
  target.current = { shown, at, row }

  const place = (open: number, dx: number, dy: number, day: number, first: number) => {
    const slide = -first * CELL * (1 - open)
    return { rows: CELL + (WEEKS - 1) * CELL * open, slide, col: Math.max(0, day) % 7 + dx, top: Math.floor(Math.max(0, day) / 7) * CELL + slide + dy }
  }
  const write = () => {
    const el = root.current
    if (!el) return
    const m = motion.current
    const p = place(m.open.x, m.dx.x, m.dy.x, target.current.at, target.current.row)
    el.style.setProperty('--rows', px(p.rows))
    el.style.setProperty('--slide', px(p.slide))
    el.style.setProperty('--pill-col', p.col.toFixed(4))
    el.style.setProperty('--pill-top', px(p.top))
  }
  const [frames] = useState(() =>
    onFrames((dt) => {
      const m = motion.current
      const to = target.current.shown === 'month' ? 1 : 0
      const was = m.open.x
      const opening = spring(m.open, to, dt, SPRING.open, 0.0005)
      const along = spring(m.dx, 0, dt, SPRING.pill, 0.002)
      const down = spring(m.dy, 0, dt, SPRING.pill, 0.05)
      write()
      if (m.open.x !== was) root.current?.closest('[data-glass-host]')?.dispatchEvent(new Event('glass-measure'))
      if (!opening && to === 0) setFolded(true)
      return opening || along || down
    }),
  )
  useLayout(() => {
    const m = motion.current
    if (m.chosen !== chosen && at >= 0 && m.at >= 0) {
      // From where it was drawn, if that could be seen: a pill in another week of the strip does not come in from there.
      const from = place(m.open.x, m.dx.x, m.dy.x, m.at, m.row)
      const here = place(m.open.x, 0, 0, at, row)
      const seen = from.top > -CELL && from.top < from.rows
      m.dx.x = seen ? from.col - here.col : 0
      m.dy.x = seen ? from.top - here.top : 0
      if (!seen) m.dx.v = m.dy.v = 0
    } else if (at < 0 || m.at < 0) {
      m.dx = { x: 0, v: 0 }
      m.dy = { x: 0, v: 0 }
    }
    Object.assign(m, { chosen, at, row })
    const to = shown === 'month' ? 1 : 0
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const resized = still && m.open.x !== to
    if (still) {
      m.open = { x: to, v: 0 }
      m.dx = { x: 0, v: 0 }
      m.dy = { x: 0, v: 0 }
    }
    // Written on every render: React has just written where things end.
    write()
    if (resized) root.current?.closest('[data-glass-host]')?.dispatchEvent(new Event('glass-measure'))
    if (shown === 'month') setFolded(false)
    else if (m.open.x === 0) setFolded(true)
    if (m.open.x !== to || m.dx.x || m.dy.x) frames.run()
  })
  useEffect(() => () => frames.stop(), [frames])

  // ── What the controls do ──

  const choose = (next: string | null) => {
    if (value === undefined) setOwnValue(next)
    onValueChange?.(next)
  }
  const step = (dir: 1 | -1) => {
    if (shown === 'month') {
      if (dir < 0) drive.previous()
      else drive.next()
      return
    }
    // The strip moves on its own; focus stays on the button.
    const to = within(addDays(anchor, dir * 7))
    setNear(to)
    if (monthOf(to) !== shownMonth) drive.setMonth(monthOf(to))
  }
  const toggleView = () => {
    const next = shown === 'week' ? 'month' : 'week'
    if (view === undefined) setOwnView(next)
    onViewChange?.(next)
  }

  // A form that is reset gives back the day it started with (a day you control stays yours).
  const field = useRef<HTMLInputElement>(null)
  const reset = useRef(() => {})
  reset.current = () => {
    if (value === undefined && chosen !== defaultValue) choose(defaultValue)
  }
  useEffect(() => {
    const form = field.current?.form
    const onReset = (event: Event) => {
      queueMicrotask(() => !event.defaultPrevented && reset.current())
    }
    form?.addEventListener('reset', onReset)
    return () => form?.removeEventListener('reset', onReset)
  }, [name])

  const markersOf = (iso: string) => {
    const found = markers?.[iso]
    return found ? (Array.isArray(found) ? found : [found]).slice(0, 3) : []
  }
  /** What a screen reader hears after the day's own name. */
  const labelsOf = (iso: string) => markersOf(iso).flatMap((marker) => (typeof marker === 'object' && marker.label ? [marker.label] : []))
  const dots = (iso: string) => {
    const list = markersOf(iso)
    return list.length ? (
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[10%] flex items-center justify-center gap-1 @max-[14rem]:-bottom-px @max-[14rem]:gap-0.5">
        {list.map((marker, i) => (
          <span
            key={i}
            className="size-1.5 rounded-full @max-[14rem]:size-1"
            style={{ background: typeof marker === 'string' ? TONES[marker] : (marker.color ?? TONES[marker.tone ?? 'neutral']) }}
          />
        ))}
      </span>
    ) : null
  }

  const navButton = 'w-9 shrink-0 px-0! @max-[14rem]:h-7 @max-[14rem]:w-7'

  const rest = place(shown === 'month' ? 1 : 0, 0, 0, at, row)

  return (
    <GlassCard slack={SLACK} className={`w-[322px] max-w-full ${className}`}>
      <div
        ref={root}
        className="@container"
        style={{ margin: PAD, '--rows': px(rest.rows), '--slide': px(rest.slide), '--pill-col': rest.col.toFixed(4), '--pill-top': px(rest.top) } as CSSProperties}
      >
        <Calendar
          role="group"
          aria-label={ariaLabel}
          aria-labelledby={labelledBy}
          value={chosen}
          onValueChange={(next) => {
            const picked = typeof next === 'string' ? next : null
            if (picked) setNear(picked)
            choose(picked)
          }}
          month={month}
          defaultMonth={ownMonth}
          onMonthChange={(next) => {
            setOwnMonth(next)
            onMonthChange?.(next)
          }}
          onFocusedChange={setNear}
          min={min}
          max={max}
          unavailable={unavailable}
          disabled={disabled}
          readOnly={readOnly}
          deselectable={deselectable}
          locale={names}
          weekStartsOn={startsOn}
          weekdayFormat="narrow"
          fixedWeeks
          today={today}
          timeZone={timeZone}
          controller={drive}
        >
          <div className="flex items-center gap-1.5 @max-[14rem]:gap-1" style={{ height: HEADER }}>
            <CalendarHeading className="min-w-0 flex-1 truncate ps-2 text-[15px] @max-[14rem]:ps-1 @max-[14rem]:text-[13px] font-semibold tracking-tight">
              {(state) => (
                <>
                  <span className="hidden @[16.5rem]:inline">{state.label}</span>
                  <span className="@[16.5rem]:hidden">{formatDate(`${state.month}-01`, names, { month: 'short', year: 'numeric' })}</span>
                </>
              )}
            </CalendarHeading>
            <GlassButton size="sm" pull={false} className={navButton} aria-label={shown === 'week' ? copy.previousWeek : copy.previousMonth} disabled={disabled || atStart} focusableWhenDisabled onClick={() => step(-1)}>
              <Chevron dir="left" />
            </GlassButton>
            <GlassButton size="sm" pull={false} className={navButton} aria-label={shown === 'week' ? copy.nextWeek : copy.nextMonth} disabled={disabled || atEnd} focusableWhenDisabled onClick={() => step(1)}>
              <Chevron dir="right" />
            </GlassButton>
            <GlassButton size="sm" pull={false} className={navButton} aria-label={shown === 'week' ? copy.expand : copy.collapse} aria-expanded={shown === 'month'} disabled={disabled} onClick={toggleView}>
              <Chevron dir={shown === 'week' ? 'down' : 'up'} />
            </GlassButton>
          </div>
          <div className="group/grid relative mt-2.5">
            <CalendarGrid className="block w-full">
              <CalendarWeekdays className="block [&>tr]:grid [&>tr]:grid-cols-7">
                {(index) => (
                  <CalendarWeekday
                    index={index}
                    className="p-0 text-center text-[11px] leading-[26px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
                    style={{ height: WEEKDAYS }}
                  />
                )}
              </CalendarWeekdays>
              {/* The strip is a window one week tall on the month, slid up to its week; it opens to all six. */}
              <CalendarWeeks className="block h-(--rows) overflow-clip [&>tr]:grid [&>tr]:translate-y-(--slide) [&>tr]:grid-cols-7">
                {(cell) => {
                  const out = shown === 'week' && folded && !week.includes(cell.date)
                  const labels = labelsOf(cell.date)
                  // In the strip the one tab stop is a day that can be seen.
                  const stop = shown === 'week' && !disabled && !cell.outside && within(cell.date) === cell.date
                  return (
                    <CalendarDay
                      value={cell.date}
                      data-glass-item=""
                      aria-describedby={labels.length ? `${id}-${cell.date}` : undefined}
                      // (UI SDK keeps its own stop, which may be a day of a week that is folded away.)
                      render={(attrs) => <td {...attrs} {...(stop ? { tabIndex: cell.date === anchor ? 0 : -1 } : {})} />}
                      className={(state) =>
                        [
                          'group/day flex items-center justify-center p-0 text-sm tabular-nums outline-none select-none',
                          out ? 'invisible' : '',
                          state.outside ? 'text-neutral-400 dark:text-neutral-500' : '',
                          state.disabled ? 'cursor-not-allowed opacity-35' : 'cursor-pointer',
                        ].join(' ')
                      }
                      style={{ height: CELL }}
                    >
                      {(state) => (
                        <span className={DAY}>
                          {state.today && <span aria-hidden className="absolute inset-1 rounded-full ring-1 ring-neutral-400/70 ring-inset dark:ring-neutral-500/70" />}
                          <span aria-hidden className="absolute inset-0 rounded-full ring-[#3291FF] ring-inset group-focus-visible/day:ring-2" />
                          <span className="relative">{state.label}</span>
                          {dots(cell.date)}
                          {labels.length > 0 && (
                            <span id={`${id}-${cell.date}`} className="sr-only">
                              {labels.map((label, i) => (
                                <span key={i}>
                                  {i > 0 && ', '}
                                  {label}
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                      )}
                    </CalendarDay>
                  )
                }}
              </CalendarWeeks>
            </CalendarGrid>
            {/* The pill: a round window on a second copy of the numbers, in its other colour. The copy
                stays still under the grid's own while the window travels. */}
            {at >= 0 && (
              <div aria-hidden className={`pointer-events-none absolute inset-x-0 h-(--rows) overflow-clip ${disabled ? 'opacity-35' : ''}`} style={{ top: WEEKDAYS }}>
                <div
                  className="absolute overflow-hidden rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                  style={
                    {
                      '--size': `min(100cqw / 7, ${CELL}px)`,
                      '--x': 'calc((var(--pill-col) + 0.5) * 100cqw / 7 - var(--size) / 2)',
                      '--y': `calc(var(--pill-top) + (${CELL}px - var(--size)) / 2)`,
                      width: 'var(--size)',
                      height: 'var(--size)',
                      top: 'var(--y)',
                      insetInlineStart: 'var(--x)',
                    } as CSSProperties
                  }
                >
                  <div className="absolute grid w-[100cqw] grid-cols-7 text-sm tabular-nums" style={{ top: 'calc(var(--slide) - var(--y))', insetInlineStart: 'calc(var(--x) * -1)' }}>
                    {days.map((day) => (
                      <span key={day} className={`flex items-center justify-center ${day === chosen ? 'font-semibold' : ''}`} style={{ height: CELL }}>
                        <span className={DAY}>
                          <span className="relative">{dateFormatter(names, { day: 'numeric' }).format(Date.UTC(2000, 0, Number(day.slice(8))))}</span>
                          {dots(day)}
                        </span>
                      </span>
                    ))}
                  </div>
                  <span className="absolute inset-0 rounded-full ring-[#3291FF] ring-inset group-has-[[data-selected]:focus-visible]/grid:ring-2" />
                </div>
              </div>
            )}
          </div>
        </Calendar>
        {name && <input ref={field} type="hidden" name={name} value={chosen ?? ''} disabled={disabled} />}
      </div>
    </GlassCard>
  )
}

export default GlassCalendar
