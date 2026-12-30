/** "2026-12-14" -> "14/12". */
export function shortDay(date: string): string {
  const [, month, day] = date.split('-')
  return `${day}/${month}`
}

/** A round axis maximum whose half is also a round number. */
export function axisMax(largest: number): number {
  const half = Math.max(1, largest / 2)
  const power = 10 ** Math.floor(Math.log10(half))
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find((m) => m * power >= half) ?? 10
  return Math.round(step * power) * 2
}
