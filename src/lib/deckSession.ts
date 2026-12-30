/*
 * Which due words a deck review session takes when there are more than it holds. Today's new
 * words have the latest due date, so oldest-first alone would leave them out. They get their
 * places first and the longest overdue words take the rest; the others stay due.
 */

/**
 * `newToday`: words added today and not yet reviewed. `oldestDue`: due words, oldest first, at
 * least `limit` of them when that many exist; it may repeat words of `newToday`.
 */
export function deckSessionRows<T extends { id: string }>(
  newToday: T[],
  oldestDue: T[],
  limit: number,
): T[] {
  const reserved = newToday.slice(0, limit)
  const taken = new Set(reserved.map((row) => row.id))
  const rest = oldestDue.filter((row) => !taken.has(row.id)).slice(0, limit - reserved.length)
  return [...reserved, ...rest]
}
