import assert from 'node:assert/strict'
import { after, before, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'

/** The «Ôn thêm» page takes the words that are not «Đã thuộc» yet and are not due today. */

const ME = 'me'

const progress = [1, 6, 7, 20, 21, 29, 30].map((interval) => ({
  id: `p${interval}`,
  user_id: ME,
  vocab_item_id: `w${interval}`,
  ease_factor: 2.5,
  interval_days: interval,
  review_count: 3,
  due_date: '2099-01-01',
  vocab_items: { deck_id: 'd1', finnish_word: `sana${interval}`, translation: `nghĩa ${interval}` },
}))

type Row = Record<string, unknown>

function column(row: Row, key: string): unknown {
  return key.split('.').reduce<unknown>((value, part) => (value as Row)[part], row)
}

const writes: string[] = []

const fakeSupabase = {
  auth: {
    async getUser() {
      return { data: { user: { id: ME } }, error: null }
    },
  },
  from(table: string) {
    let rows: Row[] =
      table === 'decks'
        ? [{ id: 'd1', owner_id: ME, name: 'Ruoka' }]
        : table === 'user_vocab_progress'
          ? progress
          : progress.map((row) => row.vocab_items)
    let single = false
    const keep = (test: (row: Row) => boolean) => {
      rows = rows.filter(test)
      return builder
    }
    const write = () => {
      writes.push(table)
      return builder
    }
    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      eq: (key: string, value: unknown) => keep((row) => column(row, key) === value),
      lt: (key: string, value: number) => keep((row) => (column(row, key) as number) < value),
      gt: (key: string, value: string) => keep((row) => (column(row, key) as string) > value),
      lte: (key: string, value: string) => keep((row) => (column(row, key) as string) <= value),
      single: () => {
        single = true
        return builder
      },
      insert: write,
      update: write,
      upsert: write,
      delete: write,
      then: (ok: (value: unknown) => unknown) =>
        Promise.resolve({ data: single ? rows[0] : rows, error: null }).then(ok),
    }
    return builder
  },
}

describe('extra review page', () => {
  let unmount: (() => Promise<void>) | null = null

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

  after(async () => {
    await unmount?.()
  })

  it('queues the words below 21 days only, without writing anything', async () => {
    const { createRoot } = await import('react-dom/client')
    const { act, createElement } = await import('react')
    const { MemoryRouter, Route, Routes } = await import('react-router-dom')
    const { ReviewPage } = await import('./ReviewPage.tsx')

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    unmount = () => act(async () => root.unmount())
    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/review/d1/extra'] },
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/review/:deckId/extra',
              element: createElement(ReviewPage),
            }),
          ),
        ),
      )
    })

    const start = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === 'Bắt đầu ôn tập',
    )
    assert.ok(start, `no start button: ${document.body.textContent}`)
    await act(async () => start.click())

    // Intervals 1, 6, 7 and 20; not 21, 29 or 30.
    assert.match(document.body.textContent ?? '', /0 \/ 4 từ/)
    assert.deepEqual(writes, [])
  })
})
