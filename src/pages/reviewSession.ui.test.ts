import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'

/*
 * The deck review session against an in-memory database that filters, orders and limits like the
 * real one: which words get into a session, and what happens when the daily number of new words
 * cannot be read.
 */

const ME = 'me'
const POOL_SIZE = 30

type Row = Record<string, unknown>

/** What my_new_word_limits answers for today; no saved row when undefined. */
let perDay: number | undefined
let limitFails = false
let progress: Row[] = []
let words: Row[] = []
/** Progress ids the page saved an answer for, in order. */
let answered: string[] = []

/** A local calendar date `offset` days from today, the form due_date is written in. */
function isoDay(offset: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** `due` words already learning, the first ones the longest overdue, and words not started. */
function seed(due: number, notStarted = 40) {
  words = Array.from({ length: due + notStarted }, (_, i) => ({
    id: `w${i}`,
    deck_id: 'd1',
    finnish_word: `sana${i}`,
    translation: `nghĩa ${i}`,
  }))
  progress = words.slice(0, due).map((word, i) => ({
    id: `p-old${String(i).padStart(2, '0')}`,
    user_id: ME,
    vocab_item_id: word.id,
    ease_factor: 2.5,
    // Not holding a pool slot, so the pool never limits these tests.
    interval_days: 10,
    review_count: 3,
    due_date: isoDay(i - due),
    last_reviewed_at: '2020-01-01T10:00:00Z',
    vocab_items: word,
  }))
}

const column = (row: Row, key: string) =>
  key.split('.').reduce<unknown>((value, part) => (value as Row)[part], row)

let inserted = 0

const fakeSupabase = {
  auth: {
    async getUser() {
      return { data: { user: { id: ME } }, error: null }
    },
  },
  async rpc() {
    if (limitFails) return { data: null, error: { code: '57014', message: 'timeout' } }
    const data = perDay === undefined ? [] : [{ deck_id: 'd1', today_words: perDay, next_words: perDay }]
    return { data, error: null }
  },
  from(table: string) {
    const tests: ((row: Row) => boolean)[] = []
    const orders: string[] = []
    let max = Infinity
    let single = false
    let countOnly = false
    let changes: Row | null = null
    const builder = {
      select: (_columns?: string, options?: { head?: boolean }) => {
        countOnly = options?.head === true
        return builder
      },
      eq: (key: string, value: unknown) => {
        tests.push((row) => column(row, key) === value)
        return builder
      },
      lte: (key: string, value: string) => {
        tests.push((row) => (column(row, key) as string) <= value)
        return builder
      },
      gte: (key: string, value: string) => {
        tests.push((row) => (column(row, key) as string) >= value)
        return builder
      },
      order: (key: string) => {
        orders.push(key)
        return builder
      },
      limit: (count: number) => {
        max = count
        return builder
      },
      single: () => {
        single = true
        return builder
      },
      update: (values: Row) => {
        changes = values
        return builder
      },
      upsert: async () => ({ error: null }),
      insert: async (rows: Row[]) => {
        for (const row of rows) {
          progress.push({
            ...row,
            id: `p-new${String(inserted++).padStart(3, '0')}`,
            last_reviewed_at: null,
            vocab_items: words.find((word) => word.id === row.vocab_item_id),
          })
        }
        return { error: null }
      },
      then: (ok: (value: unknown) => unknown, fail: (reason: unknown) => unknown) => {
        const source: Row[] =
          table === 'decks'
            ? [{ id: 'd1', owner_id: ME, name: 'Ruoka', active_pool_size: POOL_SIZE }]
            : table === 'user_vocab_progress'
              ? progress
              : table === 'vocab_items'
                ? words
                : []
        const found = source.filter((row) => tests.every((test) => test(row)))
        found.sort((a, b) => {
          for (const key of orders) {
            const [x, y] = [column(a, key) as string, column(b, key) as string]
            if (x !== y) return x < y ? -1 : 1
          }
          return 0
        })
        if (changes) {
          for (const row of found) {
            answered.push(row.id as string)
            Object.assign(row, changes)
          }
        }
        const data = found.slice(0, max).map((row) => ({ ...row }))
        const result = countOnly
          ? { data: null, count: found.length, error: null }
          : { data: single ? data[0] : data, error: null }
        return Promise.resolve(result).then(ok, fail)
      },
    }
    return builder
  },
}

describe('a deck review session', () => {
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
    perDay = undefined
    limitFails = false
    answered = []
    window.localStorage.clear()
  })

  afterEach(async () => {
    console.error = quiet
    await unmount?.()
    unmount = null
  })

  async function open() {
    const { act, createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter, Route, Routes } = await import('react-router-dom')
    const { ReviewPage } = await import('./ReviewPage.tsx')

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
          { initialEntries: ['/review/d1'] },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/review/:deckId', element: createElement(ReviewPage) }),
          ),
        ),
      )
    })

    const text = () => host.textContent ?? ''
    const button = (label: string) =>
      [...host.querySelectorAll('button')].find((element) => element.textContent === label)
    const press = async (label: string) => {
      const element = button(label)
      assert.ok(element, `no button «${label}»: ${text()}`)
      await act(async () => element.click())
    }
    // Typing only, so every answer can be read off the prompt.
    // A remembered choice is left as it is.
    const boxes = window.localStorage.getItem('muisti-review-forms')
      ? []
      : [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].slice(1)
    for (const box of boxes) await act(async () => box.click())

    const answerOne = async () => {
      const meaning = /nghĩa (\d+)/.exec(text())
      assert.ok(meaning, `no prompt: ${text()}`)
      const input = host.querySelector<HTMLInputElement>('input[type="text"]')!
      const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setValue.call(input, `sana${meaning[1]}`)
        input.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
      await press('Trả lời')
      await press('Tiếp theo')
    }
    /** Answer the whole session right and return the progress ids it held. */
    const finish = async () => {
      const from = answered.length
      while (!text().includes('Hoàn thành!')) await answerOne()
      return answered.slice(from).sort()
    }
    return { host, text, button, press, answerOne, finish }
  }

  const newIds = (session: string[]) => session.filter((id) => id.startsWith('p-new'))
  const oldIds = (session: string[]) => session.filter((id) => id.startsWith('p-old'))
  const oldest = (count: number) =>
    Array.from({ length: count }, (_, i) => `p-old${String(i).padStart(2, '0')}`)

  for (const due of [20, 21, 30, 31]) {
    for (const words of [1, 7, 20]) {
      // Above 30 due nothing is added.
      const added = due > 30 ? 0 : words
      const taken = Math.min(20, due + added)
      it(`${due} due, ${words} new a day: the first session has ${added} new and ${taken - added} oldest`, async () => {
        seed(due)
        perDay = words
        const page = await open()
        await page.press('Bắt đầu ôn tập')
        const first = await page.finish()

        assert.equal(first.length, taken)
        assert.equal(newIds(first).length, added)
        assert.deepEqual(oldIds(first), oldest(taken - added))

        // What did not fit is still due, and the next session holds it.
        const left = due + added - taken
        if (left === 0) {
          assert.equal(page.button('Ôn tiếp'), undefined)
          return
        }
        assert.match(page.text(), new RegExp(`Còn ${left} từ đến hạn hôm nay\\.`))
        await page.press('Ôn tiếp')
        const second = await page.finish()
        // At 31 the backlog is small enough after one session, so the day's words come now.
        const addedLater = due > 30 ? words : 0
        const secondSize = Math.min(20, left + addedLater)
        assert.equal(newIds(second).length, addedLater)
        assert.deepEqual(
          oldIds(second),
          oldest(due).slice(taken - added, taken - added + secondSize - addedLater),
        )
      })
    }
  }

  it('keeps places for words added earlier today and not yet reviewed', async () => {
    seed(28)
    perDay = 7
    const first = await open()
    await first.press('Bắt đầu ôn tập')
    // Left without answering: the 7 words are added, 35 are due, nothing more is added.
    await unmount!()
    unmount = null

    // Second visit: the form is remembered, but adding words still takes the click.
    const page = await open()
    await page.press('Bắt đầu ôn tập')
    const session = await page.finish()
    assert.equal(newIds(session).length, 7)
    assert.deepEqual(oldIds(session), oldest(13))
  })

  it('adds no new words on arrival, even with a remembered form', async () => {
    seed(5)
    perDay = 7
    window.localStorage.setItem('muisti-review-forms', JSON.stringify(['type']))
    const page = await open()
    assert.ok(page.button('Bắt đầu ôn tập'))
    assert.equal(progress.length, 5)
    await page.press('Bắt đầu ôn tập')
    assert.equal(progress.length, 12)
  })

  it('answers a multiple choice question with one tap, with no «Trả lời» button', async () => {
    seed(5)
    window.localStorage.setItem('muisti-review-forms', JSON.stringify(['mcq_word']))
    const page = await open()
    await page.press('Bắt đầu ôn tập')
    assert.equal(page.button('Trả lời'), undefined)
    const meaning = /nghĩa (\d+)/.exec(page.text())
    assert.ok(meaning, `no prompt: ${page.text()}`)
    const { act } = await import('react')
    const option = [...page.host.querySelectorAll('button')].find((button) =>
      button.textContent?.endsWith(`sana${meaning[1]}`),
    )
    assert.ok(option, `no option: ${page.text()}`)
    await act(async () => option.click())
    assert.match(page.text(), /Đúng!/)
    assert.equal(answered.length, 1)
    assert.ok(page.button('Tiếp theo'))
  })

  /** A progress row for a word `seed` left not started. */
  function started(index: number, id: string, reviewCount: number, dueOffset: number) {
    progress.push({
      id,
      user_id: ME,
      vocab_item_id: words[index].id,
      ease_factor: 2.5,
      interval_days: reviewCount === 0 ? 0 : 10,
      review_count: reviewCount,
      due_date: isoDay(dueOffset),
      last_reviewed_at: reviewCount === 0 ? null : '2020-01-01T10:00:00Z',
      vocab_items: words[index],
    })
  }

  it('keeps no place for a word added on an earlier day and never reviewed', async () => {
    seed(25)
    // Two days back, so it is before today's start in every time zone.
    started(25, 'p-left00', 0, -2)
    started(26, 'p-left01', 0, -2)
    // Due after every older word, so they wait their turn.
    for (const row of progress.slice(0, 25)) row.due_date = isoDay(-30)
    perDay = 7
    const page = await open()
    await page.press('Bắt đầu ôn tập')
    const session = await page.finish()

    assert.equal(newIds(session).length, 7)
    assert.deepEqual(oldIds(session), oldest(13))
    assert.equal(session.length, 20)
  })

  it('keeps no place for a reviewed word that is due today', async () => {
    seed(25)
    started(25, 'p-today0', 3, 0)
    started(26, 'p-today1', 3, 0)
    perDay = 7
    const page = await open()
    await page.press('Bắt đầu ôn tập')
    const session = await page.finish()

    assert.equal(newIds(session).length, 7)
    assert.deepEqual(oldIds(session), oldest(13))
    assert.equal(session.length, 20)
  })

  describe('when the daily number cannot be read', () => {
    beforeEach(() => {
      console.error = () => {}
      perDay = 3
      limitFails = true
    })

    const added = () => progress.filter((row) => row.review_count === 0).length
    const NOTICE = /Chưa thêm từ mới vì không đọc được số từ mới mỗi ngày\./

    it('reviews the due words, adds none, and adds the saved number on retry', async () => {
      seed(5)
      const page = await open()
      await page.press('Bắt đầu ôn tập')
      assert.match(page.text(), NOTICE)
      assert.match(page.text(), /0 \/ 5 từ/)
      assert.equal(progress.length, 5)

      // Still failing: nothing changes.
      await page.press('Thử lại')
      assert.match(page.text(), NOTICE)
      assert.equal(progress.length, 5)

      limitFails = false
      await page.press('Thử lại')
      assert.doesNotMatch(page.text(), NOTICE)
      assert.equal(progress.length, 8)
      assert.match(page.text(), /0 \/ 8 từ/)
    })

    it('offers no retry once an answer is in, until the session ends', async () => {
      seed(2)
      const page = await open()
      await page.press('Bắt đầu ôn tập')
      await page.answerOne()
      assert.match(page.text(), NOTICE)
      assert.equal(page.button('Thử lại'), undefined)

      await page.answerOne()
      assert.match(page.text(), /Hoàn thành!/)
      assert.match(page.text(), NOTICE)
      limitFails = false
      await page.press('Thử lại')
      assert.equal(added(), 3)
      assert.match(page.text(), /0 \/ 3 từ/)
    })

    it('says so and offers a retry when nothing is due either', async () => {
      seed(0)
      // A deck in use, so the number matters: one word, not due.
      progress.push({
        id: 'p-old00',
        user_id: ME,
        vocab_item_id: 'w0',
        ease_factor: 2.5,
        interval_days: 40,
        review_count: 3,
        due_date: isoDay(30),
        last_reviewed_at: '2020-01-01T10:00:00Z',
        vocab_items: words[0],
      })
      const page = await open()
      await page.press('Bắt đầu ôn tập')
      assert.match(page.text(), /Không có từ nào cần ôn hôm nay\./)
      assert.match(page.text(), NOTICE)
      assert.equal(progress.length, 1)

      limitFails = false
      await page.press('Thử lại')
      assert.equal(progress.length, 4)
      assert.match(page.text(), /0 \/ 3 từ/)
    })
  })
})
