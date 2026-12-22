import { parseActivePoolSizeDraft } from './deckLimits'

/**
 * Spinner arrows and keyboard steps change a valid value by exactly 1.
 * Typing replaces the draft, so intermediate prefixes are not treated as finished input.
 */
export function isPoolSizeSpinnerStep(previousDraft: string, nextDraft: string): boolean {
  const previous = parseActivePoolSizeDraft(previousDraft)
  const next = parseActivePoolSizeDraft(nextDraft)
  if (previous === null || next === null) return false
  return Math.abs(next - previous) === 1
}

export function shouldSavePoolSizeOnChange(previousDraft: string, nextDraft: string): boolean {
  return isPoolSizeSpinnerStep(previousDraft, nextDraft)
}
