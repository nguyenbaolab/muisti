import { Button } from './Button'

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
  return (
    <div role="group" aria-label="Chọn từ để xóa" className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-sm text-[var(--color-text)] dark:text-[var(--color-text-dark)]" aria-live="polite">
        Đã chọn {selectedCount}/{totalCount} từ
      </p>
      <Button
        type="button"
        variant="secondary"
        disabled={deleting || (shownCount === 0 && !offerClear)}
        onClick={offerClear ? onClear : onSelectAll}
      >
        {offerClear ? 'Bỏ chọn tất cả' : filtered ? `Chọn ${shownCount} từ đang hiện` : 'Chọn tất cả'}
      </Button>
      <Button type="button" variant="secondary" disabled={deleting} onClick={onCancel}>
        Hủy
      </Button>
      <Button
        type="button"
        variant="danger"
        loading={deleting}
        disabled={selectedCount === 0}
        onClick={onDelete}
      >
        {deleting ? 'Đang xóa…' : selectedCount > 0 ? `Xóa ${selectedCount} từ` : 'Xóa'}
      </Button>
    </div>
  )
}
