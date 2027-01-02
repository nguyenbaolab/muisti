import type { StudyLogLabel } from '../types/database'
import { m } from '../i18n'

export type VocabStatus = 'notStarted' | 'learning' | 'mastered'

export type VocabTableItem = {
  id: string
  finnish_word: string
  translation: string
  status?: VocabStatus
  deck_name?: string
  label?: StudyLogLabel
  learner_name?: string
}

type VocabTableProps = {
  items: VocabTableItem[]
  showStatus?: boolean
  showDeck?: boolean
  showLabel?: boolean
  showLearner?: boolean
  caption: string
  emptyMessage?: string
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

function labelText(label: StudyLogLabel): string {
  return label === 'new' ? m().table.labelNew : m().table.labelReview
}

function labelClassName(label: StudyLogLabel): string {
  if (label === 'new') {
    return 'text-[var(--color-accent)] dark:text-[var(--color-accent-dark)]'
  }
  return 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
}

export function VocabTable({
  items,
  showStatus = false,
  showDeck = false,
  showLabel = false,
  showLearner = false,
  caption,
  emptyMessage = m().table.emptyDeck,
}: VocabTableProps) {
  if (items.length === 0) {
    return (
      <p className="text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
        {emptyMessage}
      </p>
    )
  }

  return (
    <table className="w-full table-fixed border-collapse text-left">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-[var(--color-border)] dark:border-[var(--color-border-dark)]">
          <th
            scope="col"
            className="py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
          >
            {m().common.finnish}
          </th>
          <th
            scope="col"
            className="py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
          >
            {m().common.meaning}
          </th>
          {showDeck ? (
            <th
              scope="col"
              className="hidden py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] sm:table-cell dark:text-[var(--color-text-muted-dark)]"
            >
              {m().table.deck}
            </th>
          ) : null}
          {showLearner ? (
            <th
              scope="col"
              className="hidden py-2 pr-3 text-xs font-normal text-[var(--color-text-muted)] sm:table-cell dark:text-[var(--color-text-muted-dark)]"
            >
              {m().table.learner}
            </th>
          ) : null}
          {showStatus ? (
            <th
              scope="col"
              className="hidden py-2 text-xs font-normal text-[var(--color-text-muted)] sm:table-cell dark:text-[var(--color-text-muted-dark)]"
            >
              {m().common.status}
            </th>
          ) : null}
          {showLabel ? (
            <th
              scope="col"
              className="hidden py-2 text-xs font-normal text-[var(--color-text-muted)] sm:table-cell dark:text-[var(--color-text-muted-dark)]"
            >
              {m().table.label}
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr
            key={item.id}
            className="border-b border-[var(--color-border)] last:border-b-0 dark:border-[var(--color-border-dark)]"
          >
            <td className="py-3 pr-3 wrap-anywhere text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
              {item.finnish_word}
              {showStatus && item.status ? (
                <span className={`mt-0.5 block text-xs sm:hidden ${statusClassName(item.status)}`}>
                  {m().detail[item.status]}
                </span>
              ) : null}
              {showDeck && item.deck_name ? (
                <span className="mt-0.5 block text-xs text-[var(--color-text-muted)] sm:hidden dark:text-[var(--color-text-muted-dark)]">
                  {item.deck_name}
                </span>
              ) : null}
              {showLearner && item.learner_name ? (
                <span className="mt-0.5 block text-xs text-[var(--color-text-muted)] sm:hidden dark:text-[var(--color-text-muted-dark)]">
                  {item.learner_name}
                </span>
              ) : null}
              {showLabel && item.label ? (
                <span className={`mt-0.5 block text-xs sm:hidden ${labelClassName(item.label)}`}>
                  {labelText(item.label)}
                </span>
              ) : null}
            </td>
            <td className="py-3 pr-3 wrap-anywhere text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
              {item.translation}
            </td>
            {showDeck ? (
              <td className="hidden py-3 pr-3 wrap-anywhere text-sm text-[var(--color-text)] sm:table-cell dark:text-[var(--color-text-dark)]">
                {item.deck_name ?? ''}
              </td>
            ) : null}
            {showLearner ? (
              <td className="hidden py-3 pr-3 wrap-anywhere text-sm text-[var(--color-text)] sm:table-cell dark:text-[var(--color-text-dark)]">
                {item.learner_name ?? ''}
              </td>
            ) : null}
            {showStatus && item.status ? (
              <td
                className={`hidden py-3 text-sm sm:table-cell ${statusClassName(item.status)}`}
              >
                {m().detail[item.status]}
              </td>
            ) : showStatus ? (
              <td className="hidden py-3 sm:table-cell" />
            ) : null}
            {showLabel && item.label ? (
              <td className={`hidden py-3 text-sm sm:table-cell ${labelClassName(item.label)}`}>
                {labelText(item.label)}
              </td>
            ) : showLabel ? (
              <td className="hidden py-3 sm:table-cell" />
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
