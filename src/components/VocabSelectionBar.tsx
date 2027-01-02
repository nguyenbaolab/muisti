import { Button } from './Button'
import { m } from '../i18n'

type VocabSelectionBarProps = {
  selectedCount: number
  totalCount: number
  /** Fewer than totalCount while a search hides some words. */
  shownCount: number
  allShownSelected: boolean
  deleting: boolean
  onSelectAll: () => void
  onClear: () => void
  onDelete: () => void
  onCancel: () => void
}

export function VocabSelectionBar({
  selectedCount,
  totalCount,
  shownCount,
  allShownSelected,
  deleting,
  onSelectAll,
  onClear,
  onDelete,
  onCancel,
}: VocabSelectionBarProps) {
  const filtered = shownCount < totalCount
  // With some words hidden by a search, «Bỏ chọn» is offered once every shown one is ticked.
  const offerClear = allShownSelected && selectedCount > 0
  const t = m().selection
  return (
    <div role="group" aria-label={t.label} className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-sm text-[var(--color-text)] dark:text-[var(--color-text-dark)]" aria-live="polite">
        {t.count(selectedCount, totalCount)}
      </p>
      <Button
        type="button"
        variant="secondary"
        disabled={deleting || (shownCount === 0 && !offerClear)}
        onClick={offerClear ? onClear : onSelectAll}
      >
        {offerClear ? t.clear : filtered ? t.selectShown(shownCount) : t.selectAll}
      </Button>
      <Button type="button" variant="secondary" disabled={deleting} onClick={onCancel}>
        {m().common.cancel}
      </Button>
      <Button
        type="button"
        variant="danger"
        loading={deleting}
        disabled={selectedCount === 0}
        onClick={onDelete}
      >
        {deleting ? m().common.deleting : selectedCount > 0 ? t.deleteCount(selectedCount) : t.delete}
      </Button>
    </div>
  )
}
