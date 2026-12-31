import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'

/** «Số từ mới mỗi ngày» in the create and edit deck forms. */

const ME = 'me'

/** The saved row of deck d1, when there is one. */
let saved: { words_per_day: number; previous_words_per_day: number } | null = null
let failSave = false
let failLoad = false
const inserts: string[] = []
const updates: string[] = []
const upserts: unknown[] = []

const fakeSupabase = {
  auth: {
    async getUser() {
      return { data: { user: { id: ME } }, error: null }
    },
  },
  async rpc() {
    if (failLoad) return { data: null, error: { code: '57014', message: 'timeout' } }
    const data = saved
      ? [{ deck_id: 'd1', today_words: saved.previous_words_per_day, next_words: saved.words_per_day }]
      : []
    return { data, error: null }
  },
  from(table: string) {
    let inserted = false
    let written: { words_per_day: number } | null = null
    const builder = {
      select: () => builder,
      eq: () => builder,
      insert: (row: unknown) => {
        inserts.push(table)
        inserted = Boolean(row)
        return builder
      },
      update: () => {
        updates.push(table)
        return builder
      },
      upsert: (row: { words_per_day: number }) => {
        written = row
        upserts.push(row)
        return builder
      },
      single: async () => {
        if (written) {
          if (failSave) return { data: null, error: { message: 'offline' } }
          saved = {
            words_per_day: written.words_per_day,
            previous_words_per_day: saved?.previous_words_per_day ?? 7,
          }
          return { data: saved, error: null }
        }
        if (inserted) return { data: { id: 'd9' }, error: null }
        const deck = {
          id: 'd1',
          owner_id: ME,
          name: 'Ruoka',
          meaning_language: 'vi',
          description: null,
          visibility: 'private',
          active_pool_size: 20,
        }
        return { data: deck, error: null }
      },
      then: (ok: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok),
    }
    return builder
  },
}

describe('new words a day in the deck forms', () => {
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
    globalThis.FileReader = window.FileReader
    Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    mock.module(new URL('../lib/supabase.ts', import.meta.url).href, {
      namedExports: { supabase: fakeSupabase },
    })
  })

  beforeEach(() => {
    saved = null
    failSave = false
    failLoad = false
    inserts.length = 0
    updates.length = 0
    upserts.length = 0
  })

  afterEach(async () => {
    console.error = quiet
    await unmount?.()
    unmount = null
  })

  async function open(path: '/decks/new' | '/decks/d1/edit') {
    const { act, createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter, Route, Routes, useLocation } = await import('react-router-dom')
    const { CreateDeckPage } = await import('./CreateDeckPage.tsx')
    const { EditDeckPage } = await import('./EditDeckPage.tsx')

    /** Stands in for /decks and shows what it was handed. */
    function DeckList() {
      return createElement('pre', { id: 'list' }, JSON.stringify(useLocation().state))
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    unmount = async () => {
      await act(async () => root.unmount())
      host.remove()
    }
    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/decks', element: createElement(DeckList) }),
            createElement(Route, { path: '/decks/new', element: createElement(CreateDeckPage) }),
            createElement(Route, { path: '/decks/:id/edit', element: createElement(EditDeckPage) }),
          ),
        ),
      )
    })

    const tick = () => new Promise((resolve) => setTimeout(resolve, 20))
    const text = () => host.textContent ?? ''
    const listState = () => {
      const list = host.querySelector('#list')
      assert.ok(list, `still on the form: ${text()}`)
      return JSON.parse(list.textContent!) as { success: string; warning?: string; warningDeckId?: string }
    }
    /** The select whose label is «Số từ mới mỗi ngày». */
    const select = () => {
      const label = [...host.querySelectorAll('label')].find(
        (element) => element.textContent === 'Số từ mới mỗi ngày',
      )
      return label
        ? (host.querySelector(`[id="${label.htmlFor}"]`) as HTMLSelectElement)
        : null
    }
    const choose = async (value: number) => {
      const element = select()!
      await act(async () => {
        element.value = String(value)
        element.dispatchEvent(new window.Event('change', { bubbles: true }))
      })
    }
    const press = async (label: string) => {
      const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label)
      assert.ok(button, `no button «${label}»: ${text()}`)
      await act(async () => {
        button.click()
        await tick()
      })
    }
    /** Fill in the two things a new deck needs besides the defaults. */
    const fillNewDeck = async () => {
      const name = host.querySelector<HTMLInputElement>('input[type="text"]')!
      const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setValue.call(name, 'Ruoka')
        name.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
      const input = host.querySelector<HTMLInputElement>('input[type="file"]')!
      const file = new window.File(['omena;quả táo\n'], 'words.txt', { type: 'text/plain' })
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      await act(async () => {
        input.dispatchEvent(new window.Event('change', { bubbles: true }))
        await tick()
      })
    }
    return { text, listState, select, choose, press, fillNewDeck }
  }

  describe('creating a deck', () => {
    it('offers 1 to 20, starts at 7 and says from when it applies', async () => {
      const page = await open('/decks/new')
      assert.equal(page.select()!.value, '7')
      assert.deepEqual(
        [...page.select()!.options].map((option) => Number(option.value)),
        Array.from({ length: 20 }, (_, i) => i + 1),
      )
      assert.match(page.text(), /Deck mới tạo: hôm nay là 7 từ.*áp dụng từ ngày mai/)
    })

    it('saves no row for 7', async () => {
      const page = await open('/decks/new')
      await page.fillNewDeck()
      await page.press('Lưu deck')
      assert.deepEqual(upserts, [])
      assert.equal(page.listState().warning, undefined)
    })

    for (const words of [1, 20]) {
      it(`saves ${words} for the signed-in user once the deck exists`, async () => {
        const page = await open('/decks/new')
        await page.fillNewDeck()
        await page.choose(words)
        await page.press('Lưu deck')
        assert.deepEqual(upserts, [{ user_id: ME, deck_id: 'd9', words_per_day: words }])
        assert.equal(page.listState().warning, undefined)
      })
    }

    it('leaves the form with a warning when only the number fails, so no second deck', async () => {
      console.error = () => {}
      failSave = true
      const page = await open('/decks/new')
      await page.fillNewDeck()
      await page.choose(12)
      await page.press('Lưu deck')
      assert.match(page.listState().success, /Đã tạo deck «Ruoka»/)
      assert.match(page.listState().warning!, /không lưu được số từ mới mỗi ngày \(đang là 7\)/)
      assert.equal(page.listState().warningDeckId, 'd9')
      assert.deepEqual(inserts, ['decks', 'vocab_items'])
    })
  })

  describe('editing a deck', () => {
    it('shows the number last saved, and today’s while they differ', async () => {
      saved = { words_per_day: 12, previous_words_per_day: 7 }
      const page = await open('/decks/d1/edit')
      assert.equal(page.select()!.value, '12')
      assert.match(page.text(), /Hôm nay: 7 từ\. Từ ngày mai: 12 từ\./)
    })

    it('states the chosen number for tomorrow, not the one saved before', async () => {
      saved = { words_per_day: 10, previous_words_per_day: 7 }
      const page = await open('/decks/d1/edit')

      await page.choose(15)
      assert.match(page.text(), /Hôm nay: 7 từ\. Từ ngày mai: 15 từ\. Chưa lưu: bấm Lưu để áp dụng\./)
      assert.doesNotMatch(page.text(), /Từ ngày mai: 10 từ/)

      await page.choose(10)
      assert.match(page.text(), /Hôm nay: 7 từ\. Từ ngày mai: 10 từ\./)
      assert.doesNotMatch(page.text(), /Chưa lưu/)
    })

    it('does not write the number when it was not changed', async () => {
      saved = { words_per_day: 12, previous_words_per_day: 7 }
      const page = await open('/decks/d1/edit')
      await page.press('Lưu')
      assert.deepEqual(upserts, [])
      assert.deepEqual(updates, ['decks'])
      page.listState()
    })

    for (const words of [1, 7, 20]) {
      it(`saves ${words}`, async () => {
        saved = { words_per_day: 12, previous_words_per_day: 7 }
        const page = await open('/decks/d1/edit')
        await page.choose(words)
        await page.press('Lưu')
        assert.deepEqual(upserts, [{ user_id: ME, deck_id: 'd1', words_per_day: words }])
        page.listState()
      })
    }

    it('stays with a message when the number fails, and saves it on the next try', async () => {
      console.error = () => {}
      failSave = true
      const page = await open('/decks/d1/edit')
      await page.choose(3)
      await page.press('Lưu')
      assert.match(page.text(), /không lưu được số từ mới mỗi ngày \(vẫn là 7\)/)
      assert.equal(page.select()!.value, '3')

      failSave = false
      await page.press('Lưu')
      page.listState()
      assert.equal(saved!.words_per_day, 3)
      assert.deepEqual(inserts, [])
    })

    it('shows no number when it cannot be read, and saving the deck leaves it alone', async () => {
      console.error = () => {}
      saved = { words_per_day: 12, previous_words_per_day: 12 }
      failLoad = true
      const page = await open('/decks/d1/edit')
      assert.equal(page.select(), null)
      assert.match(page.text(), /Không tải được số từ mới mỗi ngày/)

      await page.press('Lưu')
      assert.deepEqual(upserts, [])
      page.listState()
    })

    it('reads the number again on request', async () => {
      console.error = () => {}
      saved = { words_per_day: 12, previous_words_per_day: 12 }
      failLoad = true
      const page = await open('/decks/d1/edit')
      failLoad = false
      await page.press('Thử lại')
      assert.equal(page.select()!.value, '12')
    })
  })
})
