import type { Deck } from '../types/database'
import { m } from '../i18n'

export function languageLabel(code: Deck['meaning_language']): string {
  return code === 'en' ? m().deck.languageEnglish : m().deck.languageVietnamese
}

export function visibilityLabel(visibility: Deck['visibility']): string {
  return visibility === 'public' ? m().deck.public : m().deck.private
}

export function sharerNameFromEmail(email: string | null | undefined): string {
  if (!email) return m().deck.anonymous
  const atIndex = email.indexOf('@')
  return atIndex === -1 ? email : email.slice(0, atIndex)
}
