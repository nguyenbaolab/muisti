import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'

/** «Số từ mới mỗi ngày» on /decks: what is shown before and after saving. */

const ME = 'me'

type Saved = { words_per_day: number; previous_words_per_day: number }

/** The signed-in user's rows, as if every save happened today. */
let saved = new Map<string, Saved>()
let failSaves = false
let failLoad = false
const upserts: unknown[] = []

const fakeSupabase = {
  auth: {
    async getUser() {
      return { data: { user: { id: ME } }, error: null }
    },
  },
  async rpc() {
    if (failLoad) return { data: null, error: { code: '57014', message: 'timeout' } }
    const data = [...saved].map(([deck_id, row]) => ({
      deck_id,
      today_words: row.previous_words_per_day,
      next_words: row.words_per_day,
    }))
    return { data, error: null }
  },
  from(table: string) {
    let written: { deck_id: string; words_per_day: number } | null = null
    const decks = [
      { id: 'd1', owner_id: ME, name: 'Ruoka', active_pool_size: 20 },
      { id: 'd2', owner_id: ME, name: 'Koti', active_pool_size: 10 },
    ].map((deck) => ({ ...deck, meaning_language: 'vi', visibility: 'private' }))
    const builder = {
      select: () => builder,
      order: () => builder,
      in: () => builder,
      upsert: (row: { deck_id: string; words_per_day: number }) => {
        written = row
        upserts.push(row)
        return builder
      },
      single: async () => {
        if (!written || failSaves) return { data: null, error: { message: 'offline' } }
        const previous = saved.get(written.deck_id)?.previous_words_per_day ?? 7
        const row = { words_per_day: written.words_per_day, previous_words_per_day: previous }
        saved.set(written.deck_id, row)
        return { data: row, error: null }
      },
      then: (ok: (value: unknown) => unknown) =>
        Promise.resolve({ data: table === 'decks' ? decks : [], error: null }).then(ok),
    }
    return builder
  },
}

describe('new words a day on the deck list', () => {
  let unmount: (() => Promise<void>) | null = null
  const quiet = console.error

  before(() => {
    const { window } = new JSDOM('<!doctype html><html><body></body></html>', {
      url: 'http://localhost/',
      pretendToBeVisual: true,
    })
    globalThis.window = window as unknown as Window & typeof globalThis
    globalThis.document = window.document
    globalThis.HTMLElement = window.HTMLElement
    globalThis.Node = window.Node
    Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    mock.module(new URL('../lib/supabase.ts', import.meta.url).href, {
      namedExports: { supabase: fakeSupabase },
    })
  })

  beforeEach(() => {
    saved = new Map()
    failSaves = false
    failLoad = false
    upserts.length = 0
  })

  afterEach(async () => {
    console.error = quiet
    await unmount?.()
    unmount = null
  })

  async function open(state?: object) {
    const { act, createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const { DecksPage } = await import('./DecksPage.tsx')

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      const initialEntries = [{ pathname: '/decks', state }]
      root.render(
        createElement(MemoryRouter, { initialEntries }, createElement(DecksPage)),
      )
    })
    unmount = async () => {
      await act(async () => root.unmount())
      host.remove()
    }

    const select = (deck: string) =>
      host.querySelector<HTMLSelectElement>(
        `select[aria-label="Số từ mới mỗi ngày cho deck ${deck}"]`,
      )
    const block = (deck: string) => select(deck)!.closest('label')!.parentElement!
    const status = (deck: string) => block(deck).querySelector('[role="status"]')!.textContent
    const choose = async (deck: string, value: number) => {
      const element = select(deck)!
      await act(async () => {
        element.value = String(value)
        element.dispatchEvent(new window.Event('change', { bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    }
    return { host, select, block, status, choose }
  }

  it('offers 1 to 20 and starts at 7', async () => {
    const page = await open()
    const element = page.select('Ruoka')!
    assert.equal(element.value, '7')
    assert.deepEqual(
      [...element.options].map((option) => Number(option.value)),
      Array.from({ length: 20 }, (_, i) => i + 1),
    )
    assert.equal(page.status('Ruoka'), '')
  })

  it('states today and tomorrow after a save, for that deck only', async () => {
    const page = await open()
    await page.choose('Ruoka', 10)
    assert.equal(page.status('Ruoka'), 'Hôm nay: 7 từ. Từ ngày mai: 10 từ.')
    assert.equal(page.status('Koti'), '')
    assert.deepEqual(upserts, [{ user_id: ME, deck_id: 'd1', words_per_day: 10 }])

    // Several changes in a day: the last one is tomorrow's, today's does not move.
    await page.choose('Ruoka', 3)
    assert.equal(page.status('Ruoka'), 'Hôm nay: 7 từ. Từ ngày mai: 3 từ.')
    await page.choose('Ruoka', 7)
    assert.equal(page.status('Ruoka'), 'Hôm nay: 7 từ. Từ ngày mai: 7 từ.')
  })

  it('still states the pending change after a reload', async () => {
    saved.set('d1', { words_per_day: 12, previous_words_per_day: 7 })
    const page = await open()
    assert.equal(page.select('Ruoka')!.value, '12')
    assert.equal(page.status('Ruoka'), 'Hôm nay: 7 từ. Từ ngày mai: 12 từ.')
  })

  it('keeps the old number and says so when saving fails', async () => {
    saved.set('d1', { words_per_day: 12, previous_words_per_day: 7 })
    console.error = () => {}
    const page = await open()
    failSaves = true
    await page.choose('Ruoka', 4)
    assert.equal(page.select('Ruoka')!.value, '12')
    assert.match(
      page.block('Ruoka').querySelector('[role="alert"]')!.textContent!,
      /Không lưu được.*Vẫn giữ 12 từ\./,
    )
    assert.equal(page.status('Ruoka'), 'Hôm nay: 7 từ. Từ ngày mai: 12 từ.')

    failSaves = false
    await page.choose('Ruoka', 4)
    assert.equal(page.block('Ruoka').querySelector('[role="alert"]'), null)
    assert.equal(page.status('Ruoka'), 'Hôm nay: 7 từ. Từ ngày mai: 4 từ.')
  })

  it('warns when the pool is smaller than the number', async () => {
    const page = await open()
    assert.doesNotMatch(page.block('Koti').textContent!, /số từ học cùng lúc là/)
    await page.choose('Koti', 15)
    assert.match(page.block('Koti').textContent!, /ít hơn 15 từ vì số từ học cùng lúc là 10\./)
  })

  const created = {
    success: 'Đã tạo deck «Koti».',
    warning: 'Deck «Koti» đã được tạo, nhưng không lưu được số từ mới mỗi ngày (đang là 7).',
    warningDeckId: 'd2',
  }
  const WARNING = /không lưu được số từ mới mỗi ngày \(đang là 7\)/

  it('keeps the warning about a new deck until that deck’s number is saved', async () => {
    console.error = () => {}
    const page = await open(created)
    assert.match(page.host.textContent!, WARNING)

    await page.choose('Ruoka', 9)
    assert.match(page.host.textContent!, WARNING)

    failSaves = true
    await page.choose('Koti', 12)
    assert.match(page.host.textContent!, WARNING)

    failSaves = false
    await page.choose('Koti', 12)
    assert.doesNotMatch(page.host.textContent!, WARNING)
    assert.match(page.host.textContent!, /Đã tạo deck «Koti»\./)
  })

  it('does not bring the warning back after a reload', async () => {
    saved.set('d2', { words_per_day: 12, previous_words_per_day: 7 })
    const page = await open(created)
    assert.doesNotMatch(page.host.textContent!, WARNING)
  })

  it('shows no number at all when the saved ones cannot be read', async () => {
    failLoad = true
    console.error = () => {}
    const page = await open()
    assert.equal(page.select('Ruoka'), null)
    assert.match(page.host.textContent!, /Không tải được số từ mới mỗi ngày/)
  })
})
