import { NEW_WORDS_PER_DAY_CHOICES, newWordsOverPoolMessage } from '../lib/dailyNewWords'
import { deckStartReviewPoolHint } from '../lib/deckLimits'
import {
  NEW_WORD_DUE_BACKLOG_LIMIT,
  NEW_WORD_SLOT_INTERVAL_DAYS,
} from '../lib/newWords'
import { visibilityLabel } from '../lib/deckLabels'
import type { Deck } from '../types/database'
import { Button } from './Button'
import { Input } from './Input'
import { RadioGroup } from './RadioGroup'
import { Select } from './Select'
import { Textarea } from './Textarea'
import { m } from '../i18n'

export type DeckFormValues = {
  name: string
  meaningLanguage: Deck['meaning_language']
  description: string
  visibility: Deck['visibility']
  activePoolSize: number
  /** The signed-in user's own number for this deck. Null when it cannot be read. */
  newWordsPerDay: number | null
}

type DeckFormProps = {
  values: DeckFormValues
  onNameChange: (name: string) => void
  onMeaningLanguageChange: (code: Deck['meaning_language']) => void
  onDescriptionChange: (description: string) => void
  onVisibilityChange: (visibility: Deck['visibility']) => void
  onActivePoolSizeChange: (size: number) => void
  onNewWordsPerDayChange: (words: number) => void
  /** Says from when the chosen number applies, which differs between a new and a saved deck. */
  newWordsHint: string
  /** Read the saved number again, offered while it is null. */
  onReloadNewWords?: () => void
  poolSizeValid: boolean
  disabled?: boolean
  autoFocusName?: boolean
  showEditPoolHint?: boolean
}

export function DeckForm({
  values,
  onNameChange,
  onMeaningLanguageChange,
  onDescriptionChange,
  onVisibilityChange,
  onActivePoolSizeChange,
  onNewWordsPerDayChange,
  newWordsHint,
  onReloadNewWords,
  poolSizeValid,
  disabled = false,
  autoFocusName = false,
  showEditPoolHint = false,
}: DeckFormProps) {
  const t = m().deckForm

  return (
    <div className="flex max-w-lg flex-col gap-5">
      <Input
        label={t.name}
        type="text"
        value={values.name}
        required
        disabled={disabled}
        autoFocus={autoFocusName}
        onChange={(event) => onNameChange(event.target.value)}
      />
      <Select
        label={t.meaningLanguage}
        value={values.meaningLanguage}
        required
        disabled={disabled}
        onChange={(event) => onMeaningLanguageChange(event.target.value as Deck['meaning_language'])}
      >
        <option value="vi">{t.optionVietnamese}</option>
        <option value="en">{t.optionEnglish}</option>
      </Select>
      <Textarea
        label={t.description}
        value={values.description}
        disabled={disabled}
        onChange={(event) => onDescriptionChange(event.target.value)}
      />
      <RadioGroup
        legend={t.visibility}
        name="visibility"
        value={values.visibility}
        disabled={disabled}
        onChange={(next) => onVisibilityChange(next as Deck['visibility'])}
        options={[
          {
            value: 'private',
            label: visibilityLabel('private'),
            description: t.privateHint,
          },
          {
            value: 'public',
            label: visibilityLabel('public'),
            description: t.publicHint,
          },
        ]}
      />
      <div>
        <Input
          label={m().deck.poolSize}
          type="number"
          min={10}
          max={30}
          step={1}
          required
          disabled={disabled}
          value={values.activePoolSize}
          error={poolSizeValid ? undefined : t.poolInvalid}
          onChange={(event) => onActivePoolSizeChange(Number(event.target.value))}
        />
        {showEditPoolHint ? (
          <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
            {t.editPoolHint}
          </p>
        ) : null}
        <details className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          <summary>{t.howPool}</summary>
          <p className="mt-1 break-words">{deckStartReviewPoolHint()}</p>
          <p className="mt-2">
            {t.howPoolBody(NEW_WORD_SLOT_INTERVAL_DAYS, NEW_WORD_DUE_BACKLOG_LIMIT)}
          </p>
        </details>
      </div>
      {values.newWordsPerDay === null ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="alert" className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
            {t.newWordsUnreadable}
          </p>
          <Button type="button" variant="secondary" disabled={disabled} onClick={onReloadNewWords}>
            {m().common.retry}
          </Button>
        </div>
      ) : (
        <div>
          <Select
            label={m().newWords.label}
            value={values.newWordsPerDay}
            disabled={disabled}
            onChange={(event) => onNewWordsPerDayChange(Number(event.target.value))}
          >
            {NEW_WORDS_PER_DAY_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </Select>
          <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
            {newWordsHint}
          </p>
          {values.newWordsPerDay > values.activePoolSize && poolSizeValid ? (
            <p className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
              {newWordsOverPoolMessage(values.newWordsPerDay, values.activePoolSize)}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}
