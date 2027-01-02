import type { SupabaseClient } from '@supabase/supabase-js'
import { m } from '../i18n'

export type VocabCardUpdateClient = Pick<SupabaseClient, 'from'>

export type VocabCardFields = {
  finnishWord: string
  translation: string
}

export type ExistingVocabCard = {
  id: string
  finnish_word: string
}

/** `error` is read when shown, so it follows a language switch. */
function failure(message: () => string, fields: VocabCardFields | null = null) {
  return {
    fields,
    get error() {
      return message()
    },
  }
}

const saveFailed = () => m().card.saveFailed

/**
 * Far-future cooldown so Level 2 pool lookup skips exercises generated from
 * the previous word/meaning. Owner UPDATE on generated_exercises is already
 * allowed by RLS; DELETE is not, so rows stay in place.
 */
export const STALE_EXERCISE_COOLDOWN_UNTIL = '9999-12-31'

/**
 * Same field rules as creating a card from an upload line:
 * trim, both sides required, Finnish word cannot contain ';',
 * and Finnish words are unique in a deck ignoring case.
 */
export function validateVocabCardEdit(args: {
  finnishWord: string
  translation: string
  vocabItemId: string
  existing: ExistingVocabCard[]
}): { fields: VocabCardFields | null; error: string | null } {
  const finnishWord = args.finnishWord.trim()
  const translation = args.translation.trim()

  if (!finnishWord) {
    return failure(() => m().card.needWord)
  }

  if (finnishWord.includes(';')) {
    return failure(() => m().card.noSemicolon)
  }

  if (!translation) {
    return failure(() => m().card.needMeaning)
  }

  const duplicate = args.existing.find(
    (item) =>
      item.id !== args.vocabItemId &&
      item.finnish_word.trim().toLowerCase() === finnishWord.toLowerCase(),
  )
  if (duplicate) {
    return failure(() => m().card.duplicate(finnishWord))
  }

  return { fields: { finnishWord, translation }, error: null }
}

/**
 * Update one existing vocab_items row in place.
 * Progress stays attached because user_vocab_progress.vocab_item_id is unchanged.
 * RLS still rejects writes from anyone who is not the deck owner.
 * A successful response with 0 rows is treated as a save error.
 */
export async function updateVocabCard(
  client: VocabCardUpdateClient,
  args: {
    deckId: string
    vocabItemId: string
    finnishWord: string
    translation: string
    existing: ExistingVocabCard[]
  },
): Promise<{ error: string | null; fields: VocabCardFields | null }> {
  const validated = validateVocabCardEdit({
    finnishWord: args.finnishWord,
    translation: args.translation,
    vocabItemId: args.vocabItemId,
    existing: args.existing,
  })
  if (validated.error || !validated.fields) {
    return validated
  }

  const { data, error } = await client
    .from('vocab_items')
    .update({
      finnish_word: validated.fields.finnishWord,
      translation: validated.fields.translation,
    })
    .eq('id', args.vocabItemId)
    .eq('deck_id', args.deckId)
    .select('id')
    .maybeSingle()

  if (error) {
    console.error(error)
    return failure(saveFailed)
  }

  if (!data) {
    return failure(saveFailed)
  }

  // Retire cached exercises even when the retry writes the same card text:
  // a previous save may have updated vocab_items and then failed this step.
  const { error: cacheError } = await client
    .from('generated_exercises')
    .update({ cooldown_until: STALE_EXERCISE_COOLDOWN_UNTIL })
    .eq('vocab_item_id', args.vocabItemId)

  if (cacheError) {
    console.error(cacheError)
    // The card row is already updated. Return the saved fields so the UI can match the database.
    return failure(() => m().card.cacheFailed, validated.fields)
  }

  return { error: null, fields: validated.fields }
}
