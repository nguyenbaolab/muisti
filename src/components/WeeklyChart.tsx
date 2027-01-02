import { useState } from 'react'
import { axisMax } from '../lib/chartFormat'
import type { WeekCount } from '../lib/learningProgress'
import { formatDayMonth, formatNumber, m } from '../i18n'

const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
const newFill = 'bg-[var(--color-series-new)] dark:bg-[var(--color-series-new-dark)]'
const reviewFill = 'bg-[var(--color-series-review)] dark:bg-[var(--color-series-review-dark)]'
const gridLine = 'border-t border-[var(--color-border)] dark:border-[var(--color-border-dark)]'

function weekSummary(week: WeekCount): string {
  return m().chart.week(formatDayMonth(week.weekStart), week.newWords, week.reviews)
}

function Bar({ value, max, fill }: { value: number; max: number; fill: string }) {
  return (
    <span
      className={`block w-full max-w-5 rounded-t-[4px] ${value > 0 ? fill : ''}`}
      // A small count stays visible as a sliver.
      style={{ height: value > 0 ? `max(2px, ${(value / max) * 100}%)` : 0 }}
    />
  )
}

function LegendItem({ fill, label }: { fill: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`inline-block size-2.5 rounded-[2px] ${fill}`} />
      {label}
    </span>
  )
}

export function WeeklyChart({ weeks }: { weeks: WeekCount[] }) {
  const [active, setActive] = useState<number | null>(null)
  const max = axisMax(Math.max(0, ...weeks.flatMap((week) => [week.newWords, week.reviews])))
  const activeWeek = active === null ? undefined : weeks[active]

  return (
    <figure className="m-0">
      <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${muted}`}>
        <LegendItem fill={newFill} label={m().chart.newWords} />
        <LegendItem fill={reviewFill} label={m().chart.reviews} />
      </div>

      <div className="mt-5 flex gap-2">
        {/* On a phone the scale is written below instead, so each week is wide enough to tap. */}
        <div
          className={`relative hidden h-36 w-8 shrink-0 text-right text-[11px] tabular-nums sm:block ${muted}`}
        >
          {[max, max / 2, 0].map((tick) => (
            <span
              key={formatNumber(tick)}
              className="absolute right-0 translate-y-1/2 leading-none"
              style={{ bottom: `${(tick / max) * 100}%` }}
            >
              {formatNumber(tick)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-36">
            {[1, 0.5, 0].map((share) => (
              <span
                key={share}
                aria-hidden="true"
                className={`absolute inset-x-0 h-0 ${gridLine}`}
                style={{ bottom: `${share * 100}%` }}
              />
            ))}
            <div className="relative flex h-full">
              {weeks.map((week, index) => (
                <button
                  key={week.weekStart}
                  type="button"
                  aria-label={weekSummary(week)}
                  onPointerEnter={() => setActive(index)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(index)}
                  className={`flex h-full min-w-0 flex-1 cursor-default items-end justify-center gap-0.5 border-0 px-0.5 py-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] ${
                    active === index ? 'bg-[var(--color-border)]/40 dark:bg-[var(--color-border-dark)]/60' : 'bg-transparent'
                  }`}
                >
                  <Bar value={week.newWords} max={max} fill={newFill} />
                  <Bar value={week.reviews} max={max} fill={reviewFill} />
                </button>
              ))}
            </div>
          </div>
          <div aria-hidden="true" className={`mt-1 flex text-[11px] tabular-nums ${muted}`}>
            {weeks.map((week) => (
              <span key={week.weekStart} className="min-w-0 flex-1 text-center">
                {formatDayMonth(week.weekStart)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <p className={`mt-1 text-xs tabular-nums sm:hidden ${muted}`}>
        {m().chart.scale(max, max / 2)}
      </p>

      {/* Fixed height, so showing a week does not move the page. */}
      <p aria-hidden="true" className="mt-2 min-h-5 text-xs text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
        {activeWeek ? weekSummary(activeWeek) : ''}
      </p>

      <details className="text-xs">
        <summary className={`cursor-pointer ${muted}`}>{m().chart.asTable}</summary>
        <table className="mt-2 w-full max-w-sm border-collapse text-left tabular-nums">
          <thead>
            <tr className={muted}>
              <th className="py-1 font-medium">{m().chart.weekFrom}</th>
              <th className="py-1 text-right font-medium">{m().chart.newWords}</th>
              <th className="py-1 text-right font-medium">{m().chart.reviews}</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.weekStart} className={gridLine}>
                <td className="py-1">
                  {formatDayMonth(week.weekStart)}
                  {week.partial ? m().chart.partial : ''}
                </td>
                <td className="py-1 text-right">{formatNumber(week.newWords)}</td>
                <td className="py-1 text-right">{formatNumber(week.reviews)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
