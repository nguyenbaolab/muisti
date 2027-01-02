import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'
import {
  detectLang,
  dictionaries,
  formatDate,
  formatDayMonth,
  formatNumber,
  getLang,
  initLang,
  LANG_STORAGE_KEY,
  m,
  setLang,
} from './index'

/** Every key with its kind: 'nav.review:string', 'common.words:function(1)'. */
function shape(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => {
    const path = prefix + key
    if (typeof entry === 'object' && entry !== null) return shape(entry, `${path}.`)
    return typeof entry === 'function' ? [`${path}:function(${entry.length})`] : [`${path}:${typeof entry}`]
  })
}

function browser(languages: string[], stored?: string) {
  const dom = new JSDOM('<!doctype html><html lang="vi"></html>', { url: 'http://localhost/' })
  if (stored !== undefined) dom.window.localStorage.setItem(LANG_STORAGE_KEY, stored)
  Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true })
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true })
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages, language: languages[0] },
    configurable: true,
  })
  return dom
}

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!

afterEach(() => {
  setLang('vi')
  delete (globalThis as { window?: unknown }).window
  delete (globalThis as { document?: unknown }).document
  Object.defineProperty(globalThis, 'navigator', realNavigator)
})

describe('choosing the language', () => {
  it('follows the first browser language: "vi…" is Vietnamese, anything else English', () => {
    assert.equal(detectLang(null, ['vi']), 'vi')
    assert.equal(detectLang(null, ['vi-VN', 'en-US']), 'vi')
    assert.equal(detectLang(null, ['VI-vn']), 'vi')
    assert.equal(detectLang(null, ['en-US', 'vi-VN']), 'en')
    assert.equal(detectLang(null, ['fi-FI']), 'en')
    assert.equal(detectLang(null, []), 'en')
  })

  it('keeps a saved choice over the browser language, and ignores anything else saved', () => {
    assert.equal(detectLang('en', ['vi-VN']), 'en')
    assert.equal(detectLang('vi', ['en-US']), 'vi')
    assert.equal(detectLang('fr', ['vi-VN']), 'vi')
    assert.equal(detectLang('', ['en-US']), 'en')
  })

  it('applies the choice on start and marks the document language', () => {
    const dom = browser(['fi-FI'])
    initLang()
    assert.equal(getLang(), 'en')
    assert.equal(dom.window.document.documentElement.lang, 'en')
  })

  it('remembers a switch for the next visit', () => {
    const dom = browser(['en-US'])
    initLang()
    setLang('vi')
    assert.equal(dom.window.localStorage.getItem(LANG_STORAGE_KEY), 'vi')
    initLang()
    assert.equal(getLang(), 'vi')
    assert.equal(m().nav.review, 'Ôn tập')
  })

  it('still works when storage is blocked', () => {
    const dom = browser(['en-US'])
    Object.defineProperty(dom.window, 'localStorage', {
      get() {
        throw new Error('blocked')
      },
    })
    initLang()
    assert.equal(getLang(), 'en')
    setLang('vi')
    assert.equal(getLang(), 'vi')
  })
})

describe('the two sets of strings', () => {
  it('have the same keys, of the same kind', () => {
    assert.deepEqual(shape(dictionaries.en).sort(), shape(dictionaries.vi).sort())
  })

  it('have no empty string', () => {
    for (const strings of Object.values(dictionaries)) {
      for (const [group, entries] of Object.entries(strings)) {
        for (const [key, value] of Object.entries(entries)) {
          if (typeof value === 'string') assert.notEqual(value.trim(), '', `${group}.${key}`)
        }
      }
    }
  })

  it('writes English counts in the singular and plural', () => {
    assert.equal(dictionaries.en.common.words(1), '1 word')
    assert.equal(dictionaries.en.common.words(0), '0 words')
    assert.equal(dictionaries.en.common.words(2), '2 words')
  })
})

describe('dates and numbers follow the chosen language', () => {
  it('in Vietnamese', () => {
    setLang('vi')
    assert.equal(formatDate('2026-12-04'), '04/12/2026')
    assert.equal(formatDayMonth('2026-12-04'), '04/12')
    assert.equal(formatNumber(1234), '1.234')
  })

  it('in English', () => {
    setLang('en')
    assert.equal(formatDate('2026-12-04'), '4 Dec 2026')
    assert.equal(formatDayMonth('2026-12-04'), '4 Dec')
    assert.equal(formatNumber(1234), '1,234')
  })
})
