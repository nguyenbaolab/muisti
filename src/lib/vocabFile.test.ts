import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  dataTransferHasFiles,
  firstVocabFile,
  isAcceptedVocabFile,
  isAcceptedVocabFileName,
  vocabFileTypeError,
} from './vocabFile.ts'
import { vi } from '../i18n/vi'

describe('isAcceptedVocabFileName', () => {
  it('accepts .txt and .csv regardless of case', () => {
    assert.equal(isAcceptedVocabFileName('words.txt'), true)
    assert.equal(isAcceptedVocabFileName('WORDS.CSV'), true)
    assert.equal(isAcceptedVocabFileName(' deck.Txt '), true)
  })

  it('rejects other extensions and names without a suffix', () => {
    assert.equal(isAcceptedVocabFileName('words.pdf'), false)
    assert.equal(isAcceptedVocabFileName('words.docx'), false)
    assert.equal(isAcceptedVocabFileName('words'), false)
    assert.equal(isAcceptedVocabFileName('.txt'), false)
    assert.equal(isAcceptedVocabFileName(''), false)
  })
})

describe('isAcceptedVocabFile', () => {
  it('accepts by extension even when MIME is empty or unexpected', () => {
    assert.equal(isAcceptedVocabFile({ name: 'a.txt', type: '' }), true)
    assert.equal(isAcceptedVocabFile({ name: 'a.csv', type: 'application/vnd.ms-excel' }), true)
  })

  it('rejects a wrong extension even if MIME looks like text', () => {
    assert.equal(isAcceptedVocabFile({ name: 'notes.pdf', type: 'text/plain' }), false)
    assert.equal(vocabFileTypeError({ name: 'notes.pdf', type: 'text/plain' }), vi.file.wrongType)
  })

  it('falls back to MIME only when the name has no extension', () => {
    assert.equal(isAcceptedVocabFile({ name: 'clipboard', type: 'text/plain' }), true)
    assert.equal(isAcceptedVocabFile({ name: 'clipboard', type: 'text/csv' }), true)
    assert.equal(isAcceptedVocabFile({ name: 'clipboard', type: 'application/pdf' }), false)
    assert.equal(vocabFileTypeError({ name: 'a.txt' }), null)
  })
})

describe('firstVocabFile', () => {
  it('returns the first entry or null', () => {
    assert.equal(firstVocabFile([{ name: 'a.txt' }, { name: 'b.csv' }])?.name, 'a.txt')
    assert.equal(firstVocabFile([]), null)
    assert.equal(firstVocabFile(null), null)
  })
})

describe('dataTransferHasFiles', () => {
  it('detects a Files drag payload', () => {
    assert.equal(dataTransferHasFiles(['Files']), true)
    assert.equal(dataTransferHasFiles(['text/plain']), false)
    assert.equal(dataTransferHasFiles(undefined), false)
  })
})

describe('vocab file picker wiring', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('CreateDeckPage and FilePracticePage share FileField drop handling', () => {
    const createSource = read('../pages/CreateDeckPage.tsx')
    const practiceSource = read('../pages/FilePracticePage.tsx')
    const fieldSource = read('../components/FileField.tsx')

    assert.match(createSource, /<FileField/)
    assert.match(createSource, /onFile=\{handleFile\}/)
    assert.match(createSource, /parseDeckFile/)
    assert.match(practiceSource, /<FileField/)
    assert.match(practiceSource, /onFile=\{handleFile\}/)
    assert.match(practiceSource, /parseDeckFile/)
    assert.match(fieldSource, /onDrop=\{handleDrop\}/)
    assert.match(fieldSource, /vocabFileTypeError/)
    assert.match(fieldSource, /window\.addEventListener\('drop'/)
  })

  it('EditDeckPage has no vocab file picker', () => {
    const editSource = read('../pages/EditDeckPage.tsx')
    assert.doesNotMatch(editSource, /FileField/)
    assert.doesNotMatch(editSource, /type="file"/)
  })
})
