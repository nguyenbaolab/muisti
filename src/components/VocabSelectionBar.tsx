import { Button } from './Button'

type VocabSelectionBarProps = {
  selectedCount: number
  totalCount: number
  deleting: boolean
  onSelectAll: () => void
  onClear: () => void
  onDelete: () => void
  onCancel: () => void
}

export function VocabSelectionBar({
  selectedCount,
  totalCount,
  deleting,
  onSelectAll,
  onClear,
  onDelete,
  onCancel,
}: VocabSelectionBarProps) {
  const allSelected = selectedCount === totalCount
  return (
    <div role="group" aria-label="Chọn từ để xóa" className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-sm text-[var(--color-text)] dark:text-[var(--color-text-dark)]" aria-live="polite">
        Đã chọn {selectedCount}/{totalCount} từ
      </p>
      <Button
        type="button"
        variant="secondary"
        disabled={deleting}
        onClick={allSelected ? onClear : onSelectAll}
      >
        {allSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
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
