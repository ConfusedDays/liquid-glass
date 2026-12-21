'use client'

// GlassCalendar: a week strip that opens into a month, on a card of frosted glass.
//
//   <GlassCalendar aria-label="Day" defaultValue="2026-12-21" />
//   <GlassCalendar value={day} onValueChange={setDay} markers={{ '2026-12-25': 'danger' }} />
//
// Behaviour is UI SDK's Calendar: one tab stop, arrow keys, Page Up and Page Down,
// Home and End, locale month and weekday names, min and max, and unavailable dates.
// The kit draws the card, the small glass controls and the selection: one quiet pill
// that travels across the grid to the chosen day, down a row as readily as along one.
// It starts as the week holding the chosen day (or today); the expand button opens the
// month in place. Needs @ui-sdk/core and @ui-sdk/react. COPY VERBATIM. MIT.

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
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { GlassButton } from './glass-button'
import { GlassCard } from './glass-card'

export type GlassCalendarView = 'week' | 'month'
export type GlassCalendarTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'
export type GlassCalendarMarker = GlassCalendarTone | { tone?: GlassCalendarTone; color?: string; label?: string }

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
  'aria-label'?: string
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

// One day cell, and the rows around it. The card's height is these added up, so the
// week opens into the month by growing, never by jumping: six weeks are always there.
const CELL = 42
const HEADER = 36
const WEEKDAYS = 26
const PAD = 14
const GAP = 10
const heightOf = (view: GlassCalendarView) => PAD * 2 + HEADER + GAP + WEEKDAYS + (view === 'month' ? CELL * 6 : CELL)

const pad2 = (v: number) => String(v).padStart(2, '0')
const isoOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const addDays = (iso: string, days: number) => {
  const d = parse(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

/** The locale's first weekday, 0 for Sunday, when the caller does not say. */
function firstWeekday(locale?: string) {
  try {
    const info = new Intl.Locale(locale ?? (typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en')) as Intl.Locale & {
      weekInfo?: { firstDay: number }
      getWeekInfo?: () => { firstDay: number }
    }
    const first = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay
    if (first) return first % 7
  } catch {
    // A locale Intl does not know: Monday, as most of the world starts.
  }
  return 1
}

const Chevron = ({ dir }: { dir: 'left' | 'right' | 'down' | 'up' }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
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
  className = '',
}: GlassCalendarProps) {
  const [ownController] = useState(createCalendarController)
  const drive = controller ?? ownController
  const [chosen, setChosen] = useState<string | null>(value ?? defaultValue)
  const [shown, setShown] = useState<GlassCalendarView>(view ?? defaultView)
  const [focused, setFocused] = useState<string | null>(null)
  const [pageLang, setPageLang] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [settled, setSettled] = useState(false)

  useEffect(() => {
    if (value !== undefined) setChosen(value)
  }, [value])
  useEffect(() => {
    if (view !== undefined) setShown(view)
  }, [view])
  useEffect(() => {
    const read = () => setPageLang(document.documentElement.lang)
    read()
    const watch = new MutationObserver(read)
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
    return () => watch.disconnect()
  }, [])

  const copy = (locale ?? pageLang).toLowerCase().startsWith('tr') ? COPY.tr : COPY.en
  const todayIso = today ?? isoOf(new Date())
  // The week on show holds the day focus is on, else the chosen day, else today.
  const anchor = focused ?? chosen ?? todayIso
  const startsOn = weekStartsOn ?? firstWeekday(locale)
  const weekStart = addDays(anchor, -((parse(anchor).getUTCDay() - startsOn + 7) % 7))
  const weekEnd = addDays(weekStart, 6)
  const inWeek = (iso: string) => iso >= weekStart && iso <= weekEnd

  const shownMonth = month ?? defaultMonth ?? (chosen ?? todayIso).slice(0, 7)
  const [monthState, setMonthState] = useState(shownMonth)
  useEffect(() => {
    if (month !== undefined) setMonthState(month)
  }, [month])
  const atStart = shown === 'month' ? !!min && monthState <= min.slice(0, 7) : !!min && weekStart <= min
  const atEnd = shown === 'month' ? !!max && monthState >= max.slice(0, 7) : !!max && weekEnd >= max

  // The selection pill: measured off the chosen day, then travelled to it. It hides
  // while the chosen day is off the card (another month, or outside the week shown).
  useLayoutEffect(() => {
    const host = root.current
    if (!host) return
    const measure = () => {
      const cell = host.querySelector<HTMLElement>('[data-glass-calendar-chosen]')
      if (!cell || cell.offsetParent === null) {
        setPill(null)
        return
      }
      const hostBox = host.getBoundingClientRect()
      const box = cell.getBoundingClientRect()
      setPill({ x: box.left - hostBox.left, y: box.top - hostBox.top, w: box.width, h: box.height })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(host)
    return () => watch.disconnect()
  }, [chosen, shown, monthState, focused])
  useEffect(() => {
    if (pill && !settled) {
      const id = requestAnimationFrame(() => setSettled(true))
      return () => cancelAnimationFrame(id)
    }
  }, [pill, settled])

  const step = (dir: 1 | -1) => {
    if (shown === 'month') {
      if (dir < 0) drive.previous()
      else drive.next()
    } else {
      drive.focus(addDays(anchor, dir * 7))
    }
  }
  const toggleView = () => {
    const next = shown === 'week' ? 'month' : 'week'
    if (view === undefined) setShown(next)
    onViewChange?.(next)
  }

  const dots = (iso: string) => {
    const found = markers?.[iso]
    if (!found) return null
    const list = (Array.isArray(found) ? found : [found]).slice(0, 3)
    return (
      <>
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-1 flex items-center justify-center gap-1">
          {list.map((marker, i) => (
            <span
              key={i}
              className="size-1.5 rounded-full"
              style={{ background: typeof marker === 'string' ? TONES[marker] : (marker.color ?? TONES[marker.tone ?? 'neutral']) }}
            />
          ))}
        </span>
        {list.map((marker, i) =>
          typeof marker === 'object' && marker.label ? (
            <span key={`label-${i}`} className="sr-only">
              {marker.label}
            </span>
          ) : null,
        )}
      </>
    )
  }

  const navButton = 'w-9 shrink-0 px-0'

  return (
    <GlassCard
      className={`w-[322px] max-w-full overflow-hidden p-0 transition-[height] duration-500 ease-[cubic-bezier(.22,1.25,.36,1)] motion-reduce:transition-none ${className}`}
      style={{ height: heightOf(shown) }}
    >
      <div ref={root} className="relative h-full" style={{ padding: PAD }}>
        {pill && (
          <span
            aria-hidden
            className={`pointer-events-none absolute top-0 left-0 rounded-full bg-neutral-900 dark:bg-white ${settled ? 'transition-transform duration-500 ease-[cubic-bezier(.22,1.35,.36,1)] motion-reduce:transition-none' : ''}`}
            style={{ width: pill.w, height: pill.h, transform: `translate(${pill.x}px, ${pill.y}px)` }}
          />
        )}
        <Calendar
          aria-label={ariaLabel}
          value={value}
          defaultValue={defaultValue}
          onValueChange={(next) => {
            const picked = typeof next === 'string' ? next : null
            if (value === undefined) setChosen(picked)
            onValueChange?.(picked)
          }}
          month={month}
          defaultMonth={defaultMonth}
          onMonthChange={(next) => {
            setMonthState(next)
            onMonthChange?.(next)
          }}
          onFocusedChange={(next) => setFocused(next)}
          min={min}
          max={max}
          unavailable={unavailable}
          disabled={disabled}
          readOnly={readOnly}
          deselectable={deselectable}
          locale={locale}
          weekStartsOn={weekStartsOn}
          weekdayFormat="narrow"
          fixedWeeks
          today={today}
          timeZone={timeZone}
          controller={drive}
          className="relative"
        >
          <div className="flex items-center gap-1.5" style={{ height: HEADER }}>
            <CalendarHeading className="min-w-0 flex-1 truncate ps-2 text-[15px] font-semibold tracking-tight" />
            <GlassButton size="sm" pull={false} className={navButton} aria-label={shown === 'week' ? copy.previousWeek : copy.previousMonth} disabled={disabled || atStart} onClick={() => step(-1)}>
              <Chevron dir="left" />
            </GlassButton>
            <GlassButton size="sm" pull={false} className={navButton} aria-label={shown === 'week' ? copy.nextWeek : copy.nextMonth} disabled={disabled || atEnd} onClick={() => step(1)}>
              <Chevron dir="right" />
            </GlassButton>
            <GlassButton size="sm" pull={false} className={navButton} aria-label={shown === 'week' ? copy.expand : copy.collapse} aria-expanded={shown === 'month'} disabled={disabled} onClick={toggleView}>
              <Chevron dir={shown === 'week' ? 'down' : 'up'} />
            </GlassButton>
          </div>
          <CalendarGrid className="mt-2.5 w-full border-collapse">
            <CalendarWeekdays>
              {(index) => (
                <CalendarWeekday
                  index={index}
                  className="p-0 text-center text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
                  style={{ height: WEEKDAYS }}
                />
              )}
            </CalendarWeekdays>
            <CalendarWeeks>
              {(cell) => {
                if (cell.hidden) return <td aria-hidden className="p-0" />
                const hiddenByWeek = shown === 'week' && !inWeek(cell.date)
                return (
                  <CalendarDay
                    value={cell.date}
                    data-glass-item=""
                    {...(cell.date === chosen && !hiddenByWeek ? { 'data-glass-calendar-chosen': '' } : {})}
                    className={(state) =>
                      [
                        'relative p-0 text-center align-middle text-sm tabular-nums outline-none select-none',
                        hiddenByWeek ? 'hidden' : '',
                        state.outside ? 'text-neutral-400 dark:text-neutral-500' : '',
                        state.disabled ? 'cursor-not-allowed opacity-35' : 'cursor-pointer',
                        state.selected ? 'font-semibold text-white dark:text-neutral-900' : '',
                        'focus-visible:rounded-full focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-inset',
                      ].join(' ')
                    }
                    style={{ width: CELL, height: CELL }}
                  >
                    {(state) => (
                      <span className="relative flex size-full items-center justify-center">
                        {state.today && !state.selected && <span aria-hidden className="absolute inset-1 rounded-full ring-1 ring-neutral-400/70 ring-inset dark:ring-neutral-500/70" />}
                        <span className="relative">{state.label}</span>
                        {dots(cell.date)}
                      </span>
                    )}
                  </CalendarDay>
                )
              }}
            </CalendarWeeks>
          </CalendarGrid>
        </Calendar>
        {name && <input type="hidden" name={name} value={chosen ?? ''} />}
      </div>
    </GlassCard>
  )
}

export default GlassCalendar
