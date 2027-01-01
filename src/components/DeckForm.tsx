import { NEW_WORDS_PER_DAY_CHOICES, newWordsOverPoolMessage } from '../lib/dailyNewWords'
import { DECK_START_REVIEW_POOL_HINT } from '../lib/deckLimits'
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
  return (
    <div className="flex max-w-lg flex-col gap-5">
      <Input
        label="Tên deck"
        type="text"
        value={values.name}
        required
        disabled={disabled}
        autoFocus={autoFocusName}
        onChange={(event) => onNameChange(event.target.value)}
      />
      <Select
        label="Ngôn ngữ nghĩa"
        value={values.meaningLanguage}
        required
        disabled={disabled}
        onChange={(event) => onMeaningLanguageChange(event.target.value as Deck['meaning_language'])}
      >
        <option value="vi">Tiếng Việt</option>
        <option value="en">English</option>
      </Select>
      <Textarea
        label="Mô tả (không bắt buộc)"
        value={values.description}
        disabled={disabled}
        onChange={(event) => onDescriptionChange(event.target.value)}
      />
      <RadioGroup
        legend="Chế độ hiển thị"
        name="visibility"
        value={values.visibility}
        disabled={disabled}
        onChange={(next) => onVisibilityChange(next as Deck['visibility'])}
        options={[
          {
            value: 'private',
            label: visibilityLabel('private'),
            description: 'Chỉ mình bạn thấy deck này.',
          },
          {
            value: 'public',
            label: visibilityLabel('public'),
            description: 'Người khác có thể xem trước và clone deck này.',
          },
        ]}
      />
      <div>
        <Input
          label="Số từ học cùng lúc"
          type="number"
          min={10}
          max={30}
          step={1}
          required
          disabled={disabled}
          value={values.activePoolSize}
          error={poolSizeValid ? undefined : 'Nhập số nguyên từ 10 đến 30.'}
          onChange={(event) => onActivePoolSizeChange(Number(event.target.value))}
        />
        {showEditPoolHint ? (
          <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
            Đổi số này không xóa từ đang học, chỉ ảnh hưởng số từ mới được thêm sau này.
          </p>
        ) : null}
        <details className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          <summary>Số này hoạt động thế nào?</summary>
          <p className="mt-1 break-words">{DECK_START_REVIEW_POOL_HINT}</p>
          <p className="mt-2">
            Mỗi lần vào ôn deck, hệ thống thêm từ mới cho đủ số này. Từ có lịch ôn cách từ {NEW_WORD_SLOT_INTERVAL_DAYS} ngày trở lên nhường chỗ cho từ mới. Khi còn hơn {NEW_WORD_DUE_BACKLOG_LIMIT} từ đến hạn thì chưa thêm.
          </p>
        </details>
      </div>
      {values.newWordsPerDay === null ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="alert" className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
            Không tải được số từ mới mỗi ngày. Lưu deck lúc này không đổi số đó.
          </p>
          <Button type="button" variant="secondary" disabled={disabled} onClick={onReloadNewWords}>
            Thử lại
          </Button>
        </div>
      ) : (
        <div>
          <Select
            label="Số từ mới mỗi ngày"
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
