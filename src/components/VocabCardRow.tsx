import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from './Button'
import { Input } from './Input'
import type { VocabStatus } from './VocabTable'
import { m } from '../i18n'

export type VocabCardRowItem = {
  id: string
  finnish_word: string
  translation: string
  status?: VocabStatus
}

type VocabCardRowProps = {
  item: VocabCardRowItem
  showStatus?: boolean
  editing: boolean
  saving: boolean
  saveError: string | null
  editLocked: boolean
  onStartEdit: () => void
  onCancel: () => void
  onSave: (finnishWord: string, translation: string) => void
  /** Set while words are being picked for deletion: a checkbox replaces the row buttons. */
  selecting?: boolean
  selected?: boolean
  onToggleSelected?: () => void
  /** A delete or another change is running, so no row may start one. */
  deleteLocked?: boolean
  deleting?: boolean
  onDelete: () => void
}

function statusClassName(status: VocabStatus): string {
  if (status === 'mastered') {
    return 'text-[var(--color-success)] dark:text-[var(--color-success-dark)]'
  }
  if (status === 'learning') {
    return 'text-[var(--color-accent)] dark:text-[var(--color-accent-dark)]'
  }
  return 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
}

function isComposingKey(event: KeyboardEvent<HTMLFormElement>): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229
}

export function VocabCardRow({
  item,
  showStatus = false,
  editing,
  saving,
  saveError,
  editLocked,
  onStartEdit,
  onCancel,
  onSave,
  selecting = false,
  selected = false,
  onToggleSelected,
  deleteLocked = false,
  deleting = false,
  onDelete,
}: VocabCardRowProps) {
  const [draftWord, setDraftWord] = useState(item.finnish_word)
  const [draftMeaning, setDraftMeaning] = useState(item.translation)
  const wordInputRef = useRef<HTMLInputElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const wasEditingRef = useRef(false)

  useEffect(() => {
    if (editing) {
      wordInputRef.current?.focus()
      wasEditingRef.current = true
      return
    }
    if (wasEditingRef.current) {
      editButtonRef.current?.focus()
      wasEditingRef.current = false
    }
  }, [editing, item.id])

  useEffect(() => {
    if (!editing || saving || !saveError) return
    wordInputRef.current?.focus()
  }, [editing, saving, saveError])

  function handleStartEdit() {
    setDraftWord(item.finnish_word)
    setDraftMeaning(item.translation)
    onStartEdit()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    onSave(draftWord, draftMeaning)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (isComposingKey(event)) return
    if (event.key === 'Enter' && saving) {
      event.preventDefault()
      return
    }
    if (event.key !== 'Escape' || saving) return
    event.preventDefault()
    onCancel()
  }

  if (editing) {
    return (
      <tr className="border-b border-[var(--color-border)] last:border-b-0 dark:border-[var(--color-border-dark)]">
        <td colSpan={3} className="max-w-0 py-3">
          <form className="min-w-0 space-y-3" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
            <Input
              ref={wordInputRef}
              label={m().common.finnish}
              value={draftWord}
              onChange={(event) => setDraftWord(event.target.value)}
              readOnly={saving}
              autoComplete="off"
            />
            <Input
              label={m().common.meaning}
              value={draftMeaning}
              onChange={(event) => setDraftMeaning(event.target.value)}
              readOnly={saving}
              autoComplete="off"
            />
            {saveError ? (
              <p role="alert" className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
                {saveError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" loading={saving} disabled={saving}>
                {saving ? m().common.saving : m().common.save}
              </Button>
              <Button type="button" variant="secondary" disabled={saving} onClick={onCancel}>
                {m().common.cancel}
              </Button>
              {/* Delete sits in the edit form, away from the buttons of every row. */}
              <Button
                type="button"
                variant="secondary"
                className="ml-auto text-[var(--color-danger)]! dark:text-[var(--color-danger-dark)]!"
                loading={deleting}
                disabled={deleteLocked}
                aria-label={m().card.deleteWordNamed(item.finnish_word)}
                onClick={onDelete}
              >
                {deleting ? m().common.deleting : m().card.deleteWord}
              </Button>
            </div>
          </form>
        </td>
        <td className="hidden py-3 sm:table-cell" />
      </tr>
    )
  }

  const checkboxId = `select-word-${item.id}`

  return (
    <tr className="border-b border-[var(--color-border)] last:border-b-0 dark:border-[var(--color-border-dark)]">
      {selecting ? (
        <td className="py-3 pr-2">
          <input
            id={checkboxId}
            type="checkbox"
            className="block size-5 accent-[var(--color-accent)] dark:accent-[var(--color-accent-dark)]"
            aria-label={m().card.selectWordNamed(item.finnish_word)}
            checked={selected}
            disabled={deleteLocked}
            onChange={onToggleSelected}
          />
        </td>
      ) : null}
      <td className="max-w-0 py-3 pr-3 wrap-anywhere text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
        {selecting ? (
          <label htmlFor={checkboxId} className="block cursor-pointer">
            {item.finnish_word}
          </label>
        ) : (
          item.finnish_word
        )}
        {showStatus && item.status ? (
          <span className={`mt-0.5 block text-xs sm:hidden ${statusClassName(item.status)}`}>
            {m().detail[item.status]}
          </span>
        ) : null}
      </td>
      <td className="max-w-0 py-3 pr-3 wrap-anywhere text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
        {item.translation}
      </td>
      {showStatus && item.status ? (
        <td className={`hidden py-3 pr-3 text-sm sm:table-cell ${statusClassName(item.status)}`}>
          {m().detail[item.status]}
        </td>
      ) : showStatus ? (
        <td className="hidden py-3 pr-3 sm:table-cell" />
      ) : null}
      {selecting ? null : (
        <td className="py-3 text-right whitespace-nowrap">
          <Button
            ref={editButtonRef}
            type="button"
            variant="secondary"
            className="px-2.5!"
            disabled={editLocked}
            aria-label={m().card.editCardNamed(item.finnish_word)}
            onClick={handleStartEdit}
          >
            {m().common.edit}
          </Button>
        </td>
      )}
    </tr>
  )
}
