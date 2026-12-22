import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { foldSearchText, foldedIncludes } from './foldSearch.ts'

describe('foldSearchText', () => {
  it('strips Vietnamese tones and maps đ/Đ to d', () => {
    assert.equal(foldSearchText('nhà'), 'nha')
    assert.equal(foldSearchText('Đường'), 'duong')
    assert.equal(foldSearchText('đường'), 'duong')
    assert.equal(foldSearchText('NGHĨA'), 'nghia')
  })

  it('maps Finnish ä/ö to a/o, including uppercase', () => {
    assert.equal(foldSearchText('päivä'), 'paiva')
    assert.equal(foldSearchText('yö'), 'yo')
    assert.equal(foldSearchText('Äiti'), 'aiti')
    assert.equal(foldSearchText('Öljy'), 'oljy')
  })

  it('treats NFC and NFD spellings as the same text', () => {
    const nfc = 'päivä'.normalize('NFC')
    const nfd = 'päivä'.normalize('NFD')
    assert.notEqual(nfc, nfd)
    assert.equal(foldSearchText(nfc), foldSearchText(nfd))
    assert.equal(foldSearchText('nhà'.normalize('NFD')), 'nha')
  })
})

describe('foldedIncludes', () => {
  it('matches a query typed without diacritics', () => {
    assert.equal(foldedIncludes('päivä', 'paiva'), true)
    assert.equal(foldedIncludes('nhà cửa', 'nha'), true)
    assert.equal(foldedIncludes('đường', 'duong'), true)
    assert.equal(foldedIncludes('talo', 'kissa'), false)
  })

  it('treats a blank query as a match', () => {
    assert.equal(foldedIncludes('talo', '   '), true)
  })
})
