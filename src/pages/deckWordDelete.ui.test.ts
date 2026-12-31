import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { helsinkiIsoDate } from '../lib/helsinkiDate.ts'

/** Deleting words on /decks/:id, and what the log and the progress numbers show afterwards. */

const ME = 'me'
const DECK = 'd1'
const TODAY = helsinkiIsoDate(new Date())

type Row = Record<string, unknown>

type Database = {
  decks: Row[]
  vocab_items: Row[]
  user_vocab_progress: Row[]
  study_log: Row[]
}

function seed(): Database {
  const word = (id: string, finnish_word: string, translation: string) => ({
    id,
    deck_id: DECK,
    finnish_word,
    translation,
    created_at: `2026-01-01T00:00:0${id.slice(1)}Z`,
  })
  const progress = (vocabItemId: string, interval: number) => ({
    id: `p-${vocabItemId}`,
    user_id: ME,
    vocab_item_id: vocabItemId,
    ease_factor: 2.5,
    interval_days: interval,
    review_count: 1,
    due_date: '2099-01-01',
    last_reviewed_at: new Date().toISOString(),
  })
  const logged = (vocabItemId: string, finnish_word: string, translation: string) => ({
    id: `l-${vocabItemId}`,
    user_id: ME,
    vocab_item_id: vocabItemId,
    deck_id: DECK,
    deck_name: 'Koti',
    finnish_word,
    translation,
    label: 'new',
    log_date: TODAY,
    created_at: new Date().toISOString(),
  })
  return {
    decks: [
      {
        id: DECK,
        owner_id: ME,
        name: 'Koti',
        description: null,
        meaning_language: 'vi',
        visibility: 'private',
        active_pool_size: 20,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    vocab_items: [word('w1', 'talo', 'nhà'), word('w2', 'kissa', 'mèo'), word('w3', 'koira', 'chó')],
    user_vocab_progress: [progress('w1', 30), progress('w2', 3)],
    study_log: [logged('w1', 'talo', 'nhà'), logged('w2', 'kissa', 'mèo')],
  }
}

let db = seed()
/**
 * 'refuse' is how RLS answers someone who is not the owner: success, 0 rows. 'lost' and 'offline'
 * delete the rows but the answer never arrives; 'offline' also stays unreachable afterwards.
 */
let deleteMode: 'allow' | 'refuse' | 'error' | 'lost' | 'offline' = 'allow'
let deletes: { table: string; rows: number }[] = []
let confirms: string[] = []
let confirmAnswer = true

const column = (row: Row, key: string): unknown =>
  key.split('.').reduce<unknown>((value, part) => (value as Row | undefined)?.[part], row)

/** The foreign keys of the schema: progress goes with the word, the log keeps its snapshot. */
function removeWords(ids: Set<unknown>) {
  db.vocab_items = db.vocab_items.filter((row) => !ids.has(row.id))
  db.user_vocab_progress = db.user_vocab_progress.filter((row) => !ids.has(row.vocab_item_id))
  db.study_log = db.study_log.map((row) => (ids.has(row.vocab_item_id) ? { ...row, vocab_item_id: null } : row))
}

function joined(table: keyof Database): Row[] {
  if (table === 'user_vocab_progress') {
    return db.user_vocab_progress.map((row) => ({
      ...row,
      vocab_items: db.vocab_items.find((item) => item.id === row.vocab_item_id),
    }))
  }
  if (table === 'decks') {
    return db.decks.map((deck) => ({
      ...deck,
      vocab_items: [{ count: db.vocab_items.filter((item) => item.deck_id === deck.id).length }],
    }))
  }
  return db[table]
}

const fakeSupabase = {
  auth: {
    async getUser() {
      return { data: { user: { id: ME } }, error: null }
    },
  },
  async rpc(name: string) {
    if (name === 'study_log_users') return { data: [{ user_id: ME, display_name: 'me' }], error: null }
    if (name === 'my_new_word_limits') return { data: [], error: null }
    const dates = [...new Set(db.study_log.map((row) => row.log_date as string))]
    return {
      data: dates.map((date) => {
        const count = db.study_log.filter((row) => row.log_date === date).length
        return { log_date: date, word_count: count, new_count: count, review_count: 0 }
      }),
      error: null,
    }
  },
  from(table: keyof Database) {
    const tests: ((row: Row) => boolean)[] = []
    let single = false
    let deleting = false
    const keep = (test: (row: Row) => boolean) => {
      tests.push(test)
      return builder
    }
    let wordIds: unknown[] | null = null
    const run = () => {
      // The read after a delete: the deck with whichever of those words it still has.
      if (wordIds) {
        if (deleteMode === 'offline') return { data: null, error: { message: 'Failed to fetch' } }
        const left = db.vocab_items.filter((row) => wordIds!.includes(row.id))
        return { data: { id: DECK, vocab_items: left.map((row) => ({ id: row.id })) }, error: null }
      }
      const rows = joined(table).filter((row) => tests.every((test) => test(row)))
      if (!deleting) return { data: single ? (rows[0] ?? null) : rows, error: null }
      if (deleteMode === 'error') return { data: null, error: { message: 'permission denied' } }
      const gone = deleteMode === 'refuse' ? [] : rows
      deletes.push({ table, rows: gone.length })
      removeWords(new Set(gone.map((row) => row.id)))
      if (deleteMode === 'lost' || deleteMode === 'offline') {
        return { data: null, error: { message: 'TypeError: Failed to fetch' } }
      }
      return { data: gone.map((row) => ({ id: row.id })), error: null }
    }
    const builder = {
      select: () => builder,
      order: () => builder,
      range: () => builder,
      delete: () => {
        deleting = true
        return builder
      },
      eq: (key: string, value: unknown) => keep((row) => column(row, key) === value),
      gte: (key: string, value: string) => keep((row) => (column(row, key) as string) >= value),
      in: (key: string, values: unknown[]) => {
        if (key !== 'vocab_items.id') return keep((row) => values.includes(column(row, key)))
        wordIds = values
        return builder
      },
      single: () => {
        single = true
        return builder
      },
      then: (ok: (value: unknown) => unknown) => Promise.resolve(run()).then(ok),
    }
    return builder
  },
}

describe('deleting words on the deck page', () => {
  let createRoot: typeof import('react-dom/client').createRoot
  let act: typeof import('react').act
  let createElement: typeof import('react').createElement
  let router: typeof import('react-router-dom')
  let DeckDetailPage: typeof import('./DeckDetailPage.tsx').DeckDetailPage
  let StudyLogPage: typeof import('./StudyLogPage.tsx').StudyLogPage
  let root: ReturnType<typeof createRoot> | null = null

  before(async () => {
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
    window.confirm = (message?: string) => {
      confirms.push(message ?? '')
      return confirmAnswer
    }
    mock.module(new URL('../lib/supabase.ts', import.meta.url).href, {
      namedExports: { supabase: fakeSupabase },
    })
    ;({ createRoot } = await import('react-dom/client'))
    ;({ act, createElement } = await import('react'))
    router = await import('react-router-dom')
    ;({ DeckDetailPage } = await import('./DeckDetailPage.tsx'))
    ;({ StudyLogPage } = await import('./StudyLogPage.tsx'))
  })

  beforeEach(() => {
    db = seed()
    deleteMode = 'allow'
    deletes = []
    confirms = []
    confirmAnswer = true
    mock.method(console, 'error', () => {})
  })

  async function unmount() {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  }

  afterEach(unmount)

  async function render(path: string, route: string, page: () => unknown) {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(
        createElement(
          router.MemoryRouter,
          { initialEntries: [path] },
          createElement(
            router.Routes,
            null,
            createElement(router.Route, { path: route, element: createElement(page as () => null) }),
          ),
        ),
      )
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
  }

  const renderDeck = () => render(`/decks/${DECK}`, '/decks/:id', DeckDetailPage)

  const buttons = () => [...document.querySelectorAll('button')]
  const button = (match: (label: string) => boolean) => {
    const found = buttons().find((node) => match(node.getAttribute('aria-label') ?? node.textContent ?? ''))
    assert.ok(found, `button not found on: ${document.body.textContent}`)
    return found
  }
  const press = async (label: string) => {
    const target = button((text) => text === label)
    await act(async () => target.click())
  }
  /** A single word is deleted from its edit form. */
  const deleteOne = async (word: string) => {
    if (!buttons().some((node) => node.getAttribute('aria-label') === `Xóa từ ${word}`)) {
      await press(`Sửa thẻ ${word}`)
    }
    await press(`Xóa từ ${word}`)
  }
  const tick = async (word: string) => {
    const box = document.querySelector<HTMLInputElement>(`input[aria-label="Chọn từ ${word}"]`)
    assert.ok(box, `no checkbox for ${word}`)
    await act(async () => box.click())
  }
  const words = () =>
    ['talo', 'kissa', 'koira'].filter((word) =>
      [...document.querySelectorAll('tbody tr')].some(
        (row) =>
          row.textContent?.includes(word) ||
          [...row.querySelectorAll('input')].some((input) => input.value === word),
      ),
    )
  const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? ''

  it('deletes one word after asking, and recounts the deck', async () => {
    await renderDeck()
    await deleteOne('talo')

    assert.equal(confirms.length, 1)
    assert.match(confirms[0], /Xóa từ «talo»\?/)
    assert.match(confirms[0], /Tiến độ học của từ này cũng bị xóa\. Không thể hoàn tác\./)
    assert.doesNotMatch(confirms[0], /công khai/)
    assert.deepEqual(words(), ['kissa', 'koira'])
    assert.deepEqual(deletes, [{ table: 'vocab_items', rows: 1 }])
    assert.match(document.body.textContent ?? '', /2 từ/)

    await act(async () => document.querySelector<HTMLButtonElement>('#deck-detail-tab-summary')?.click())
    const stats = [...document.querySelectorAll('.grid > div')].map((node) => node.textContent)
    assert.deepEqual(stats, ['Tổng số từ2', 'Đã học1', 'Chưa học1', 'Đã thuộc0', 'Đang học1', 'Đến hạn hôm nay0'])
  })

  it('keeps delete off the rows until a word is being edited', async () => {
    await renderDeck()
    assert.equal(buttons().some((node) => node.getAttribute('aria-label') === 'Xóa từ talo'), false)
    await press('Sửa thẻ talo')
    assert.equal(button((text) => text === 'Xóa từ talo').disabled, false)
  })

  it('searches a long deck, and «select all» takes only the words on screen', async () => {
    for (let n = 4; n <= 12; n += 1) {
      db.vocab_items.push({ id: `x${n}`, deck_id: DECK, finnish_word: `sana${n}`, translation: `từ ${n}`, created_at: '2026-01-02T00:00:00Z' })
    }
    await renderDeck()
    const search = document.querySelector<HTMLInputElement>('input[type="search"]')
    assert.ok(search, 'no search box')
    const type = async (value: string) => {
      const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setValue.call(search, value)
        search.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
    }
    // Meaning search without the tone marks.
    await type('nha')
    assert.deepEqual(words(), ['talo'])
    await press('Chọn để xóa')
    await press('Chọn 1 từ đang hiện')
    assert.match(document.body.textContent ?? '', /Đã chọn 1\/12 từ/)
    await type('zzz')
    assert.match(document.body.textContent ?? '', /Không có từ nào khớp\./)
    await type('')
    assert.match(document.body.textContent ?? '', /Đã chọn 1\/12 từ/)
  })

  it('has no search box on a short deck', async () => {
    await renderDeck()
    assert.equal(document.querySelector('input[type="search"]'), null)
  })

  it('deletes the ticked words in one go', async () => {
    await renderDeck()
    await press('Chọn để xóa')
    assert.equal(button((text) => text === 'Xóa').disabled, true)
    assert.equal(buttons().some((node) => node.getAttribute('aria-label') === 'Sửa thẻ talo'), false)

    await tick('talo')
    await tick('koira')
    await press('Xóa 2 từ')

    assert.match(confirms[0], /Xóa 2 từ: «talo», «koira»\?/)
    assert.match(confirms[0], /Không thể hoàn tác/)
    assert.deepEqual(words(), ['kissa'])
    // Selection mode ends and the list is back to its row buttons.
    assert.equal(document.querySelector('input[type="checkbox"]'), null)
    assert.equal(document.activeElement?.textContent, 'Chọn để xóa')
  })

  it('can take every word at once', async () => {
    await renderDeck()
    await press('Chọn để xóa')
    await press('Chọn tất cả')
    await press('Xóa 3 từ')

    assert.match(document.body.textContent ?? '', /Deck này chưa có từ vựng\./)
    assert.equal(db.vocab_items.length, 0)
  })

  it('deletes nothing when the confirmation is cancelled', async () => {
    confirmAnswer = false
    await renderDeck()
    await deleteOne('talo')
    // The cancelled delete leaves the edit form open.
    await press('Hủy')
    await press('Chọn để xóa')
    await tick('kissa')
    await press('Xóa 1 từ')

    assert.equal(confirms.length, 2)
    assert.deepEqual(deletes, [])
    assert.deepEqual(words(), ['talo', 'kissa', 'koira'])
    assert.match(document.body.textContent ?? '', /Đã chọn 1\/3 từ/)
  })

  it('says other people lose the word too when the deck is public', async () => {
    db.decks[0].visibility = 'public'
    confirmAnswer = false
    await renderDeck()
    await deleteOne('talo')

    assert.match(confirms[0], /mất với cả người khác/)
  })

  it('offers no delete to somebody who does not own the deck', async () => {
    db.decks[0].owner_id = 'someone-else'
    db.decks[0].visibility = 'public'
    await renderDeck()

    assert.match(document.body.textContent ?? '', /Bạn không có quyền xem trang này/)
    assert.equal(buttons().length, 0)
    assert.equal(document.querySelector('input[type="checkbox"]'), null)
  })

  for (const mode of ['refuse', 'error'] as const) {
    it(`keeps the word on screen and says so when the database ${mode === 'refuse' ? 'deletes 0 rows' : 'returns an error'}`, async () => {
      deleteMode = mode
      await renderDeck()
      await deleteOne('talo')

      assert.match(alertText(), /Không xóa được từ/)
      assert.deepEqual(words(), ['talo', 'kissa', 'koira'])
      assert.equal(button((text) => text === 'Xóa từ talo').disabled, false)
    })
  }

  it('keeps a failed selection ticked so it can be tried again', async () => {
    deleteMode = 'refuse'
    await renderDeck()
    await press('Chọn để xóa')
    await press('Chọn tất cả')
    await press('Xóa 3 từ')

    assert.match(alertText(), /Không xóa được 3 từ/)
    assert.match(document.body.textContent ?? '', /Đã chọn 3\/3 từ/)

    deleteMode = 'allow'
    await press('Xóa 3 từ')
    assert.equal(alertText(), '')
    assert.equal(db.vocab_items.length, 0)
  })

  it('removes the word when it was deleted but the answer was lost', async () => {
    deleteMode = 'lost'
    await renderDeck()
    await deleteOne('talo')

    assert.equal(alertText(), '')
    assert.deepEqual(words(), ['kissa', 'koira'])
  })

  it('does not claim the delete failed when the connection stays down', async () => {
    deleteMode = 'offline'
    await renderDeck()
    await deleteOne('talo')

    assert.match(alertText(), /Chưa biết từ đã được xóa hay chưa/)
    assert.doesNotMatch(alertText(), /Không xóa được/)
    assert.deepEqual(words(), ['talo', 'kissa', 'koira'])
  })

  it('leaves a word studied today in the log, its practice and the progress numbers', async () => {
    await renderDeck()
    await deleteOne('talo')
    await unmount()

    await render('/log', '/log', StudyLogPage)
    const log = document.body.textContent ?? ''
    assert.equal(document.querySelector('[role="alert"]'), null)
    assert.match(log, /talo/)
    assert.match(log, /Hôm nay · 2 từ/)
    assert.match(log, /Luyện từ hôm nay/)
    assert.match(log, /Luyện từ mới hôm nay \(2\)/)

    const { loadLearningProgress } = await import('../lib/learningProgressData.ts')
    const progress = await loadLearningProgress(fakeSupabase as never, ME, TODAY)
    assert.equal(progress.totals.last7.newWords, 2)
    const [deck] = progress.decks
    assert.deepEqual(
      [deck.total, deck.started, deck.graduated, deck.notStarted],
      [2, 1, 0, 1],
    )
  })
})
