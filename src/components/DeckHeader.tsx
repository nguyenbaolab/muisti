import type { ReactNode } from 'react'
import { languageLabel, visibilityLabel } from '../lib/deckLabels'
import type { Deck } from '../types/database'
import { m } from '../i18n'

type DeckHeaderProps = {
  name: string
  description?: string | null
  meaningLanguage: Deck['meaning_language']
  wordCount: number
  visibility?: Deck['visibility']
  sharedBy?: string
  actions?: ReactNode
}

export function DeckHeader({
  name,
  description,
  meaningLanguage,
  wordCount,
  visibility,
  sharedBy,
  actions,
}: DeckHeaderProps) {
  const metaParts = [m().deck.meaningIn(languageLabel(meaningLanguage))]
  if (visibility) metaParts.push(visibilityLabel(visibility))
  metaParts.push(m().common.words(wordCount))
  if (sharedBy) metaParts.push(m().deck.sharedBy(sharedBy))

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* On a phone the name has its own line. From sm up the buttons sit beside it while it
            keeps at least the basis width, and wrap below it otherwise. */}
        <h1 className="mb-0 min-w-0 grow basis-full break-words sm:basis-48">{name}</h1>
        {actions ? (
          <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {description ? (
        <p className="mt-2 break-words text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
          {description}
        </p>
      ) : null}
      <p className="mt-2 break-words text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
        {metaParts.join(' · ')}
      </p>
    </div>
  )
}
