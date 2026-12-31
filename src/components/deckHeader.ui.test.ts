import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DeckHeader } from './DeckHeader.tsx'

/*
 * Nothing here lays the page out, so this pins what makes the buttons wrap instead of squeezing
 * the name: a full line for the name on a phone and a minimum width beside the buttons above it.
 */
describe('deck header', () => {
  it('gives the name its own line on a phone and a floor beside the buttons', () => {
    const html = renderToStaticMarkup(
      createElement(DeckHeader, {
        name: 'Sanasto: koti ja keittiö',
        meaningLanguage: 'vi',
        wordCount: 3,
        actions: createElement('button', null, 'Sửa'),
      }),
    )
    const classes = /<h1 class="([^"]*)"/.exec(html)![1].split(' ')
    for (const name of ['basis-full', 'sm:basis-48', 'grow', 'min-w-0', 'break-words']) {
      assert.ok(classes.includes(name), `h1 lacks ${name}`)
    }
    assert.ok(!classes.includes('flex-1'), 'flex-1 would reset the basis to 0')
    assert.match(html, /<div class="flex flex-wrap[^"]*"><h1/)
  })

  it('breaks a long unbroken string under the name instead of widening the page', () => {
    const long = 'https://example.test/' + 'a'.repeat(200)
    const html = renderToStaticMarkup(
      createElement(DeckHeader, {
        name: 'Ruoka',
        description: long,
        meaningLanguage: 'vi',
        wordCount: 3,
        sharedBy: long,
      }),
    )
    const paragraphs = [...html.matchAll(/<p class="([^"]*)"/g)].map((match) => match[1].split(' '))
    assert.equal(paragraphs.length, 2)
    for (const classes of paragraphs) assert.ok(classes.includes('break-words'), classes.join(' '))
  })
})
