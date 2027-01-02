/**
 * The interface language. A small typed dictionary instead of a library: two languages, no
 * lazy loading, and the compiler checks that both have the same keys.
 *
 * `m()` returns the current strings, so plain functions outside React can use them too. The app
 * root calls `useLang()`, which re-renders the whole tree after a switch without remounting it,
 * so a running review session is kept. User data (words, meanings, deck names) is never
 * translated.
 */
import { useCallback, useState, useSyncExternalStore } from 'react'
import { en } from './en'
import { LOCALES, type Lang } from './locale'
import { vi, type Messages } from './vi'

export type { Lang, Messages }

export const LANG_STORAGE_KEY = 'muisti-lang'

export const dictionaries: Record<Lang, Messages> = { vi, en }

/** A saved choice wins. Otherwise the browser's first language: "vi…" is Vietnamese, else English. */
export function detectLang(stored: string | null, preferred: readonly string[]): Lang {
  if (stored === 'vi' || stored === 'en') return stored
  return preferred[0]?.toLowerCase().startsWith('vi') ? 'vi' : 'en'
}

// Vietnamese until initLang() runs, which main.tsx does before the first render.
let current: Lang = 'vi'
const listeners = new Set<() => void>()

function apply(lang: Lang) {
  current = lang
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  for (const listener of listeners) listener()
}

export function initLang(): void {
  let stored: string | null = null
  try {
    stored = window.localStorage.getItem(LANG_STORAGE_KEY)
  } catch {
    // Storage blocked: follow the browser.
  }
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language]
  apply(detectLang(stored, preferred))
}

export function setLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang)
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
  apply(lang)
}

export function getLang(): Lang {
  return current
}

export function m(): Messages {
  return dictionaries[current]
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang)
}

/**
 * State for a message that stays on screen, such as an error. It keeps the function that builds
 * the text, not the text, so the message follows a later language switch.
 */
export function useMessage(): [string | null, (message: (() => string) | null) => void] {
  const [held, setHeld] = useState<{ text: () => string } | null>(null)
  const set = useCallback((message: (() => string) | null) => {
    setHeld(message ? { text: message } : null)
  }, [])
  return [held ? held.text() : null, set]
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(LOCALES[current]).format(value)
}

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`)
}

/** "2026-12-14" -> "14/12/2026" or "14 Dec 2026". */
export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat(LOCALES[current], {
    timeZone: 'UTC',
    year: 'numeric',
    month: current === 'vi' ? '2-digit' : 'short',
    day: current === 'vi' ? '2-digit' : 'numeric',
  }).format(utcDate(isoDate))
}

/** "2026-12-14" -> "14/12" or "14 Dec". */
export function formatDayMonth(isoDate: string): string {
  // vi-VN writes a day and month alone as "14-12"; the interface has always used a slash.
  if (current === 'vi') return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`
  return new Intl.DateTimeFormat(LOCALES.en, { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(
    utcDate(isoDate),
  )
}
