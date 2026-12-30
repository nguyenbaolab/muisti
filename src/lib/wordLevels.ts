/*
 * The three levels of a started word, read from its current review interval. They are nested:
 * «Đã học» is every started word, «Đã nhớ» those of them at REMEMBERED_INTERVAL_DAYS or more,
 * «Đã thuộc» those at GRADUATED_INTERVAL_DAYS or more. A level is not stored, so a forgotten
 * word, whose interval the scheduler resets, drops back with it.
 *
 * Both numbers are conventions, not measured ones; 21 days is what Anki calls a mature card.
 */

/** interval_days at which a word counts as «Đã nhớ». */
export const REMEMBERED_INTERVAL_DAYS = 7

/** interval_days at which a word counts as «Đã thuộc». */
export const GRADUATED_INTERVAL_DAYS = 21

export function isRemembered(intervalDays: number): boolean {
  return intervalDays >= REMEMBERED_INTERVAL_DAYS
}

export function isGraduated(intervalDays: number): boolean {
  return intervalDays >= GRADUATED_INTERVAL_DAYS
}

/** Every word of the deck is started and «Đã thuộc». `intervals` has one entry per started word. */
export function isDeckGraduated(totalWords: number, intervals: number[]): boolean {
  return totalWords > 0 && intervals.length === totalWords && intervals.every(isGraduated)
}
