import { DECK_START_REVIEW_POOL_HINT } from '../lib/deckLimits'
import {
  MAX_NEW_WORDS_PER_DAY,
  NEW_WORD_DUE_BACKLOG_LIMIT,
  NEW_WORD_SLOT_INTERVAL_DAYS,
} from '../lib/newWords'
import { visibilityLabel } from '../lib/deckLabels'
import type { Deck } from '../types/database'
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
}

type DeckFormProps = {
  values: DeckFormValues
  onNameChange: (name: string) => void
  onMeaningLanguageChange: (code: Deck['meaning_language']) => void
  onDescriptionChange: (description: string) => void
  onVisibilityChange: (visibility: Deck['visibility']) => void
  onActivePoolSizeChange: (size: number) => void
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
        <p className="mt-2 break-words text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          {DECK_START_REVIEW_POOL_HINT}
        </p>
        <p className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          Mỗi lần vào ôn deck, hệ thống thêm từ mới cho đủ số này. Từ có lịch ôn cách từ {NEW_WORD_SLOT_INTERVAL_DAYS} ngày trở lên nhường chỗ cho từ mới. Sau đợt đầu, mỗi ngày thêm tối đa {MAX_NEW_WORDS_PER_DAY} từ; khi còn hơn {NEW_WORD_DUE_BACKLOG_LIMIT} từ đến hạn thì chưa thêm.
        </p>
        {showEditPoolHint ? (
          <p className="mt-1 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
            Đổi số này không xóa từ đang học, chỉ ảnh hưởng số từ mới được thêm sau này.
          </p>
        ) : null}
      </div>
    </div>
  )
}
