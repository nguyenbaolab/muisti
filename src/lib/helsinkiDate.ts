/** The study log groups days by the Finnish calendar day, regardless of the device time zone. */
export const LOG_TIME_ZONE = 'Europe/Helsinki'

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: LOG_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Calendar date (YYYY-MM-DD) in Europe/Helsinki for an instant.
 * Uses Intl time zone data, so DST changes (EET <-> EEST) and midnight are handled by the
 * platform. Matches the `log_date` the database trigger computes with
 * `AT TIME ZONE 'Europe/Helsinki'`.
 */
export function helsinkiIsoDate(instant: Date | number = new Date()): string {
  const parts = formatter.formatToParts(instant)
  const pick = (type: 'year' | 'month' | 'day') => parts.find((p) => p.type === type)?.value
  const year = pick('year')
  const month = pick('month')
  const day = pick('day')
  if (!year || !month || !day) {
    throw new Error('Could not format Helsinki date')
  }
  return `${year}-${month}-${day}`
}

/** The instant the current Helsinki day began. DST changes at 03:00, so midnight always exists. */
export function helsinkiDayStart(instant: Date): Date {
  const today = helsinkiIsoDate(instant)
  // Finland is UTC+3 in summer and UTC+2 in winter.
  const summer = new Date(Date.parse(`${today}T00:00:00+03:00`))
  return helsinkiIsoDate(summer) === today ? summer : new Date(Date.parse(`${today}T00:00:00+02:00`))
}

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30, 2026-2-3, ...). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

/** Calendar arithmetic on YYYY-MM-DD strings. UTC is used so DST cannot shift the result. */
export function addIsoDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function isoDayDiff(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** Monday of the week that contains `date`. */
export function mondayOf(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  return addIsoDays(date, -((weekday + 6) % 7))
}
