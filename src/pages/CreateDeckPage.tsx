import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../components/Button'
import { DeckForm } from '../components/DeckForm'
import { FileField } from '../components/FileField'
import { backLinkBlockClassName } from '../components/linkClasses'
import { ParseErrorList } from '../components/ParseErrorList'
import { VocabTable } from '../components/VocabTable'
import { saveDailyNewWords } from '../lib/dailyNewWords'
import { parseDeckFile, type ParseError, type ValidLine } from '../lib/deckParser'
import { NEW_WORDS_PER_DAY_DEFAULT } from '../lib/newWords'
import { VOCAB_FILE_ACCEPT } from '../lib/vocabFile'
import { supabase } from '../lib/supabase'
import type { Deck } from '../types/database'
import type { DecksLocationState } from './DecksPage'
import { m, useMessage } from '../i18n'

function saveBlockedReason(args: {
  name: string
  poolSizeValid: boolean
  parsed: boolean
  fileName: string | null
  errors: ParseError[]
  validLines: ValidLine[]
  saving: boolean
}): string | null {
  if (args.saving) return null
  const t = m().createDeck
  if (args.name.trim() === '') return t.needName
  if (!args.poolSizeValid) return t.needPool
  if (!args.parsed || !args.fileName) return t.needFile
  if (args.errors.length > 0) return t.fixErrors
  if (args.validLines.length === 0) return t.noValidLines
  return null
}

export function CreateDeckPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [meaningLanguage, setMeaningLanguage] = useState<Deck['meaning_language']>('vi')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<Deck['visibility']>('private')
  const [activePoolSize, setActivePoolSize] = useState(20)
  const [newWordsPerDay, setNewWordsPerDay] = useState(NEW_WORDS_PER_DAY_DEFAULT)
  const [validLines, setValidLines] = useState<ValidLine[]>([])
  const [errors, setErrors] = useState<ParseError[]>([])
  const [fileName, setFileName] = useState<string | null>(null)
  const [parsed, setParsed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useMessage()

  const poolSizeValid =
    Number.isInteger(activePoolSize) && activePoolSize >= 10 && activePoolSize <= 30

  const canSave =
    errors.length === 0 &&
    validLines.length > 0 &&
    name.trim() !== '' &&
    poolSizeValid &&
    !saving

  const blockedReason = saveBlockedReason({
    name,
    poolSizeValid,
    parsed,
    fileName,
    errors,
    validLines,
    saving,
  })

  function handleFile(file: File) {
    setSaveError(null)
    setValidLines([])
    setErrors([])
    setParsed(false)
    setFileName(null)

    const reader = new FileReader()
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : ''
      const result = parseDeckFile(content)
      setValidLines(result.validLines)
      setErrors(result.errors)
      setFileName(file.name)
      setParsed(true)
    }
    reader.onerror = () => {
      setSaveError(() => m().file.readFailed)
      setParsed(false)
    }
    reader.readAsText(file)
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return

    setSaving(true)
    setSaveError(null)

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setSaveError(() => m().common.noSession)
      setSaving(false)
      return
    }

    const trimmedName = name.trim()
    const trimmedDescription = description.trim()

    const { data: deck, error: insertDeckError } = await supabase
      .from('decks')
      .insert({
        owner_id: user.id,
        name: trimmedName,
        meaning_language: meaningLanguage,
        description: trimmedDescription === '' ? null : trimmedDescription,
        visibility,
        active_pool_size: activePoolSize,
      })
      .select('id')
      .single()

    if (insertDeckError || !deck) {
      console.error(insertDeckError)
      setSaveError(() => m().createDeck.failed)
      setSaving(false)
      return
    }

    const rows = validLines.map((line) => ({
      deck_id: deck.id as string,
      finnish_word: line.finnishWord,
      translation: line.translation,
    }))

    const { error: insertVocabError } = await supabase.from('vocab_items').insert(rows)

    if (insertVocabError) {
      await supabase.from('decks').delete().eq('id', deck.id)
      console.error(insertVocabError)
      setSaveError(() => m().createDeck.failed)
      setSaving(false)
      return
    }

    // The deck exists from here on, so a failure below leaves the form: saving again would make a
    // second deck. A deck without a saved number has the default.
    let newWordsNotSaved = false
    if (newWordsPerDay !== NEW_WORDS_PER_DAY_DEFAULT) {
      const result = await saveDailyNewWords(supabase, {
        userId: user.id,
        deckId: deck.id as string,
        words: newWordsPerDay,
      })
      if (result.error !== null) {
        newWordsNotSaved = true
      }
    }

    navigate('/decks', {
      replace: true,
      state: {
        created: trimmedName,
        newWordsNotSaved,
        warningDeckId: deck.id as string,
      } satisfies DecksLocationState,
    })
  }

  const t = m().createDeck

  return (
    <div className="mx-auto max-w-lg">
      <p>
          <Link to="/decks" className={backLinkBlockClassName}>
          ← Decks
        </Link>
      </p>
      <h1>{t.title}</h1>

      <form className="mt-6" onSubmit={(e) => void handleSave(e)}>
        <DeckForm
          values={{
            name,
            meaningLanguage,
            description,
            visibility,
            activePoolSize,
            newWordsPerDay,
          }}
          onNameChange={setName}
          onMeaningLanguageChange={setMeaningLanguage}
          onDescriptionChange={setDescription}
          onVisibilityChange={setVisibility}
          onActivePoolSizeChange={setActivePoolSize}
          onNewWordsPerDayChange={setNewWordsPerDay}
          newWordsHint={t.newWordsHint(NEW_WORDS_PER_DAY_DEFAULT)}
          poolSizeValid={poolSizeValid}
          disabled={saving}
          autoFocusName
        />

        <div className="mt-5 max-w-lg">
          <FileField
            label={m().file.vocabLabel}
            accept={VOCAB_FILE_ACCEPT}
            fileName={fileName}
            disabled={saving}
            hint={t.fileHint}
            onFile={handleFile}
          />
        </div>

        {parsed ? (
          <section className="mt-10">
            <h2>{t.preview}</h2>
            <p className="mt-2 text-sm text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]">
              {t.validCount(validLines.length)}
              {' · '}
              <span
                className={
                  errors.length > 0
                    ? 'text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]'
                    : undefined
                }
              >
                {t.errorCount(errors.length)}
              </span>
            </p>
            {errors.length > 0 ? (
              <div className="mt-4">
                <ParseErrorList errors={errors} />
              </div>
            ) : null}
            {validLines.length > 0 ? (
              <div className="mt-6">
                <VocabTable
                  items={validLines.map((line) => ({
                    id: `${line.lineNumber}-${line.finnishWord}`,
                    finnish_word: line.finnishWord,
                    translation: line.translation,
                  }))}
                  caption={t.previewCaption}
                />
              </div>
            ) : null}
          </section>
        ) : null}

        {saveError ? (
          <p role="alert" className="mt-6 text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
            {saveError}
          </p>
        ) : null}

        <div className="mt-8">
          <Button type="submit" variant="primary" loading={saving} disabled={!canSave} className="w-full sm:w-auto">
            {saving ? m().common.saving : t.submit}
          </Button>
          {!canSave && !saving && blockedReason ? (
            <p
              role="status"
              className="mt-2 text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]"
            >
              {blockedReason}
            </p>
          ) : null}
        </div>
      </form>
    </div>
  )
}
