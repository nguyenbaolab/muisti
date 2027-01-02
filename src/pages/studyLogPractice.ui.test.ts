import assert from 'node:assert/strict'
import { afterEach, before, describe, it, mock } from 'node:test'
import { JSDOM } from 'jsdom'
import type { StudyLogEntry } from '../types/database.ts'
import { logPracticeLocationState } from '../lib/filePracticePreset.ts'

const ME = '99999999-9999-4999-8999-999999999999'
const OTHER = '11111111-1111-4111-8111-111111111111'
const TODAY = '2026-12-27'
const RealDate = Date

type FakeRow = StudyLogEntry

function row(
  partial: Pick<FakeRow, 'id' | 'user_id' | 'finnish_word' | 'translation' | 'log_date'>,
): FakeRow {
  return {
    vocab_item_id: partial.id,
    deck_id: 'd1',
    deck_name: 'Koti',
    label: 'new',
    created_at: `${partial.log_date}T10:00:00Z`,
    ...partial,
  }
}

const seedRows: FakeRow[] = [
  row({ id: 't1', user_id: ME, finnish_word: 'talo', translation: 'house', log_date: TODAY }),
  row({ id: 't2', user_id: ME, finnish_word: 'kissa', translation: 'cat', log_date: TODAY }),
  row({ id: 'a1', user_id: ME, finnish_word: 'kirja', translation: 'book', log_date: '2026-12-18' }),
  row({ id: 'b1', user_id: ME, finnish_word: 'yo', translation: 'night', log_date: '2026-12-17' }),
  row({
    id: 'o1',
    user_id: OTHER,
    finnish_word: 'muu',
    translation: 'other',
    log_date: TODAY,
  }),
  row({
    id: 'o2',
    user_id: OTHER,
    finnish_word: 'yksin',
    translation: 'alone',
    log_date: '2026-12-16',
  }),
]

let rows = seedRows.map((entry) => ({ ...entry }))
let nowMs = RealDate.parse('2026-12-27T10:00:00Z')
let queryDelayMs = 0
let emptyOwnDates = new Set<string>()

function delay<T>(value: T): Promise<T> {
  if (queryDelayMs <= 0) return Promise.resolve(value)
  return new Promise((resolve) => {
    setTimeout(() => resolve(value), queryDelayMs)
  })
}

const fakeSupabase = {
  auth: {
    async getUser() {
      return { data: { user: { id: ME } }, error: null }
    },
  },
  rpc(name: string, args?: { p_user_id: string | null }) {
    if (name === 'study_log_users') {
      return delay({
        data: [
          { user_id: ME, display_name: 'me' },
          { user_id: OTHER, display_name: 'bob' },
        ],
        error: null,
      })
    }
    const mine = rows.filter((entry) => !args?.p_user_id || entry.user_id === args.p_user_id)
    const dates = [...new Set(mine.map((entry) => entry.log_date))].sort().reverse()
    return delay({
      data: dates.map((date) => {
        const list = mine.filter((entry) => entry.log_date === date)
        const newCount = list.filter((entry) => entry.label === 'new').length
        return {
          log_date: date,
          word_count: list.length,
          new_count: newCount,
          review_count: list.length - newCount,
        }
      }),
      error: null,
    })
  },
  from(table: string) {
    const filters: [string, unknown][] = []
    let range: [number, number] = [0, 999]
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (key: string, value: unknown) => {
        filters.push([key, value])
        return builder
      },
      order: () => builder,
      range: (from: number, to: number) => {
        range = [from, to]
        return builder
      },
      then: (ok: (value: unknown) => unknown, bad?: (error: unknown) => unknown) => {
        const dateFilter = filters.find(([key]) => key === 'log_date')?.[1]
        const userFilter = filters.find(([key]) => key === 'user_id')?.[1]
        let data =
          table === 'study_log'
            ? rows.filter((entry) =>
                filters.every(([key, value]) => (entry as Record<string, unknown>)[key] === value),
              )
            : []
        if (
          typeof dateFilter === 'string' &&
          userFilter === ME &&
          emptyOwnDates.has(dateFilter)
        ) {
          data = []
        }
        return delay({ data: data.slice(range[0], range[1] + 1), error: null }).then(ok, bad)
      },
    }
    return builder
  },
}

function installDom() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'http://localhost/log',
    pretendToBeVisual: true,
  })
  const { window } = dom
  globalThis.window = window as unknown as Window & typeof globalThis
  globalThis.document = window.document
  globalThis.HTMLElement = window.HTMLElement
  globalThis.Node = window.Node
  globalThis.MutationObserver = window.MutationObserver
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
  globalThis.getComputedStyle = window.getComputedStyle.bind(window)
  globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0) as unknown as number
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true
}

function installFakeDate() {
  class FakeDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(nowMs)
      else super(...(args as [string | number | Date]))
    }
    static now() {
      return nowMs
    }
  }
  globalThis.Date = FakeDate as DateConstructor
}

async function waitFor(check: () => boolean, label: string, timeoutMs = 2500) {
  const start = RealDate.now()
  while (RealDate.now() - start < timeoutMs) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`Timed out waiting for ${label}. Page: ${document.body.textContent}`)
}

function practiceButton(): HTMLButtonElement | null {
  return (
    [...document.querySelectorAll('button')].find((button) => {
      const text = button.textContent ?? ''
      return text.startsWith('Luyện từ') && !text.startsWith('Luyện từ mới')
    }) ?? null
  )
}

function newWordsButton(): HTMLButtonElement {
  const button = [...document.querySelectorAll('button')].find((node) =>
    (node.textContent ?? '').startsWith('Luyện từ mới hôm nay'),
  )
  assert.ok(button, 'the new-words button is always on the page')
  return button
}

function typeButton(name: 'Từ mới' | 'Tất cả' | 'Ôn lại'): HTMLButtonElement {
  const group = document.querySelector('[role="group"][aria-label="Loại từ"]')
  const button = [...(group?.querySelectorAll('button') ?? [])].find((node) =>
    (node.textContent ?? '').startsWith(name),
  )
  assert.ok(button, `missing word type button ${name}`)
  return button
}

function tableRows(): string[] {
  return [...document.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '')
}

function tableWords(): string[] {
  return [...document.querySelectorAll('tbody tr')].map(
    (tr) => tr.querySelector('td')?.firstChild?.textContent ?? '',
  )
}

function buttonByText(text: string): HTMLButtonElement | null {
  return (
    [...document.querySelectorAll('button')].find((node) => node.textContent === text) ?? null
  )
}

function clickDateChip(date: string) {
  const chips = [...document.querySelectorAll('button')]
  // Chips show the date as the interface writes it (dd/mm/yyyy in Vietnamese).
  const shown = date.split('-').reverse().join('/')
  const byDate = chips.find((button) => (button.textContent ?? '').startsWith(shown))
  if (byDate) {
    byDate.click()
    return
  }
  const todayChip = chips.find((button) => (button.textContent ?? '').startsWith('Hôm nay'))
  assert.ok(todayChip && date === TODAY, `missing date chip ${date}`)
  todayChip.click()
}

async function rerenderLogAfterMidnight(
  act: typeof import('react').act,
) {
  const search = document.querySelector('input[type="search"]') as HTMLInputElement | null
  assert.ok(search, 'search box should be on the loaded log')
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(search, 'ta')
    search.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

describe('study log practice page wiring', () => {
  let createRoot: typeof import('react-dom/client').createRoot
  let act: typeof import('react').act
  let createElement: typeof import('react').createElement
  let MemoryRouter: typeof import('react-router-dom').MemoryRouter
  let Route: typeof import('react-router-dom').Route
  let Routes: typeof import('react-router-dom').Routes
  let useLocation: typeof import('react-router-dom').useLocation
  let StudyLogPage: typeof import('./StudyLogPage.tsx').StudyLogPage
  let FilePracticePage: typeof import('./FilePracticePage.tsx').FilePracticePage
  let root: ReturnType<typeof createRoot> | null = null

  before(async () => {
    installDom()
    installFakeDate()
    mock.module(new URL('../lib/supabase.ts', import.meta.url).href, {
      namedExports: { supabase: fakeSupabase },
    })
    ;({ createRoot } = await import('react-dom/client'))
    ;({ act, createElement } = await import('react'))
    ;({ MemoryRouter, Route, Routes, useLocation } = await import('react-router-dom'))
    ;({ StudyLogPage } = await import('./StudyLogPage.tsx'))
    ;({ FilePracticePage } = await import('./FilePracticePage.tsx'))
  })

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    document.body.innerHTML = ''
    rows = seedRows.map((entry) => ({ ...entry }))
    nowMs = RealDate.parse('2026-12-27T10:00:00Z')
    queryDelayMs = 0
    emptyOwnDates = new Set()
  })

  async function renderLog() {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/log'] },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/log', element: createElement(StudyLogPage) }),
            createElement(Route, {
              path: '/practice-file',
              element: createElement(function PracticeState() {
                const location = useLocation()
                return createElement(
                  'pre',
                  { 'data-testid': 'practice-state' },
                  JSON.stringify(location.state),
                )
              }),
            }),
          ),
        ),
      )
    })
    await waitFor(() => !document.body.textContent?.includes('Đang tải...'), 'log load')
  }

  async function renderPractice(state: unknown) {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          { initialEntries: [{ pathname: '/practice-file', state }] },
          createElement(FilePracticePage),
        ),
      )
    })
  }

  type PracticeStateShape = {
    date?: string
    newOnly?: boolean
    lines?: { finnishWord: string }[]
  }

  function practiceState(): PracticeStateShape | null {
    const node = document.querySelector('[data-testid="practice-state"]')
    if (!node?.textContent) return null
    return JSON.parse(node.textContent) as PracticeStateShape
  }

  async function click(button: HTMLButtonElement | null) {
    assert.ok(button)
    await act(async () => {
      button.click()
    })
  }

  async function pickLearner(value: string) {
    const learner = document.querySelector('select')
    assert.ok(learner)
    await act(async () => {
      learner.value = value
      learner.dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    await waitFor(() => !document.body.textContent?.includes('Đang tải...'), 'learner load')
  }

  async function waitForNewWordsLabel(count: number) {
    await waitFor(
      () => newWordsButton().textContent === `Luyện từ mới hôm nay (${count})`,
      `new-words count ${count}`,
    )
  }

  /** Two new words in two decks, one review, and somebody else's new word, all today. */
  function seedMixedToday() {
    const base = { user_id: ME, log_date: TODAY }
    rows = [
      row({ ...base, id: 'n1', finnish_word: 'talo', translation: 'house' }),
      {
        ...row({ ...base, id: 'n2', finnish_word: 'kissa', translation: 'cat' }),
        deck_id: 'd2',
        deck_name: 'Eläimet',
      },
      { ...row({ ...base, id: 'r1', finnish_word: 'kirja', translation: 'book' }), label: 'review' },
      row({ id: 'o1', user_id: OTHER, finnish_word: 'muu', translation: 'other', log_date: TODAY }),
    ]
  }

  it('opens on new words from every deck, with counts, and can show the rest', async () => {
    seedMixedToday()
    await renderLog()
    assert.equal(typeButton('Từ mới').getAttribute('aria-pressed'), 'true')
    assert.equal(typeButton('Từ mới').textContent, 'Từ mới (2)')
    assert.equal(typeButton('Tất cả').textContent, 'Tất cả (3)')
    assert.equal(typeButton('Ôn lại').textContent, 'Ôn lại (1)')
    assert.deepEqual(tableWords(), ['talo', 'kissa'])
    assert.ok(tableRows()[0]?.includes('Koti'))
    assert.ok(tableRows()[1]?.includes('Eläimet'))

    await click(typeButton('Tất cả'))
    assert.deepEqual(tableWords(), ['talo', 'kissa', 'kirja'])
    await click(typeButton('Ôn lại'))
    assert.deepEqual(tableWords(), ['kirja'])

    // Deck chips combine with the word type, and the counts follow the deck.
    await click(buttonByText('Eläimet'))
    assert.equal(typeButton('Tất cả').textContent, 'Tất cả (1)')
    assert.equal(typeButton('Ôn lại').textContent, 'Ôn lại (0)')
    await click(typeButton('Từ mới'))
    assert.deepEqual(tableWords(), ['kissa'])
  })

  it('says a day has no new words and offers to show all of them', async () => {
    rows = [{ ...seedRows[0], label: 'review' }]
    await renderLog()
    assert.match(document.body.textContent ?? '', /Ngày này không có từ mới\./)
    assert.equal(document.querySelector('table'), null)
    await click(buttonByText('Xem tất cả (1)'))
    assert.deepEqual(tableWords(), ['talo'])
    assert.equal(typeButton('Tất cả').getAttribute('aria-pressed'), 'true')
  })

  it('keeps the chosen word type when the day changes', async () => {
    await renderLog()
    await click(typeButton('Tất cả'))
    await act(async () => {
      clickDateChip('2026-12-18')
    })
    await waitFor(() => !document.body.textContent?.includes('Đang tải...'), 'old day')
    assert.equal(typeButton('Tất cả').getAttribute('aria-pressed'), 'true')
  })

  it('disables the new-words button and says why when there is nothing new today', async () => {
    rows = [{ ...seedRows[0], label: 'review' }, ...seedRows.slice(2)]
    await renderLog()
    await waitForNewWordsLabel(0)
    assert.equal(newWordsButton().disabled, true)
    assert.match(document.body.textContent ?? '', /Hôm nay bạn chưa học từ mới nào\./)
    // The today practice button still works from the review word.
    assert.equal(practiceButton()?.textContent, 'Luyện từ hôm nay')
    assert.equal(practiceButton()?.disabled, false)
  })

  it('practices the caller\'s new words of today whatever the page is showing', async () => {
    seedMixedToday()
    rows.push(
      row({ id: 'old', user_id: ME, finnish_word: 'yo', translation: 'night', log_date: '2026-12-18' }),
    )
    await renderLog()
    await act(async () => {
      clickDateChip('2026-12-18')
    })
    await waitFor(() => !document.body.textContent?.includes('Đang tải...'), 'old day')
    await pickLearner(OTHER)
    await click(typeButton('Ôn lại'))
    await waitForNewWordsLabel(2)

    await click(newWordsButton())
    await waitFor(() => practiceState() !== null, 'practice navigation')
    const state = practiceState()
    assert.equal(state?.date, TODAY)
    assert.equal(state?.newOnly, true)
    assert.deepEqual(
      state?.lines?.map((line) => line.finnishWord),
      ['talo', 'kissa'],
    )
  })

  it('after midnight, the new-words button follows the new Helsinki day', async () => {
    nowMs = RealDate.parse('2026-12-27T21:59:00Z')
    await renderLog()
    await waitForNewWordsLabel(2)
    nowMs = RealDate.parse('2026-12-27T22:00:00Z')
    await click(newWordsButton())
    await waitFor(
      () => (document.body.textContent ?? '').includes('Hôm nay chưa có từ mới để luyện.'),
      'new day empty message',
    )
    assert.equal(practiceState(), null)
    await waitForNewWordsLabel(0)
    assert.equal(newWordsButton().disabled, true)
  })

  it('shows the new-words caption on the practice page', async () => {
    const lines = [{ lineNumber: 1, finnishWord: 'kirja', translation: 'book' }]
    await renderPractice(logPracticeLocationState(lines, TODAY, { newOnly: true }))
    await waitFor(
      () => (document.body.textContent ?? '').includes('Từ mới hôm nay — 1 từ'),
      'new-words caption',
    )
  })

  it('shows the practice button from the caller\'s own words, not the learner on screen', async () => {
    await renderLog()
    const learner = document.querySelector('select')
    assert.ok(learner)
    await act(async () => {
      learner.value = OTHER
      learner.dispatchEvent(new window.Event('change', { bubbles: true }))
    })
    await waitFor(() => !document.body.textContent?.includes('Đang tải...'), 'other learner load')
    assert.ok(practiceButton(), 'own words today should still offer practice while viewing bob')

    await act(async () => {
      clickDateChip('2026-12-16')
    })
    await waitFor(() => !document.body.textContent?.includes('Đang tải...'), 'empty own day')
    assert.equal(practiceButton(), null)
  })

  it('sends the selected day and that day\'s own words to file practice', async () => {
    await renderLog()
    await act(async () => {
      clickDateChip('2026-12-18')
    })
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ ngày 18/12/2026', 'old-day button')
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(() => practiceState() !== null, 'practice navigation')
    const state = practiceState()
    assert.equal(state?.date, '2026-12-18')
    assert.deepEqual(
      state?.lines?.map((line) => line.finnishWord),
      ['kirja'],
    )
  })

  it('drops an in-flight practice load when the selected day changes', async () => {
    await renderLog()
    await act(async () => {
      clickDateChip('2026-12-18')
    })
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ ngày 18/12/2026', 'old-day button')
    queryDelayMs = 250
    await act(async () => {
      practiceButton()?.click()
    })
    await act(async () => {
      clickDateChip('2026-12-17')
    })
    await new Promise((resolve) => setTimeout(resolve, 400))
    assert.equal(practiceState(), null)
    assert.match(document.body.textContent ?? '', /17\/12\/2026/)
  })

  it('shows the empty-day message when the chosen day has no practice lines', async () => {
    await renderLog()
    await act(async () => {
      clickDateChip('2026-12-18')
    })
    await waitFor(() => practiceButton() !== null, 'practice button')
    emptyOwnDates.add('2026-12-18')
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(
      () => (document.body.textContent ?? '').includes('Ngày này chưa có từ nào để luyện.'),
      'empty practice message',
    )
    assert.equal(practiceState(), null)
  })

  it('loads the word list that /log sent to the practice page', async () => {
    const lines = [
      { lineNumber: 1, finnishWord: 'kirja', translation: 'book' },
      { lineNumber: 2, finnishWord: 'kynä', translation: 'pen' },
    ]
    await renderPractice(logPracticeLocationState(lines, '2026-12-18'))
    await waitFor(
      () => (document.body.textContent ?? '').includes('Từ ngày 18/12/2026 — 2 từ'),
      'preset caption',
    )
    const count = document.querySelector('input[type="number"]') as HTMLInputElement | null
    assert.equal(count?.value, '2')
  })

  it('after midnight, today practice follows the new Helsinki day', async () => {
    nowMs = RealDate.parse('2026-12-27T21:59:00Z')
    await renderLog()
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ hôm nay', 'today button')
    nowMs = RealDate.parse('2026-12-27T22:00:00Z')
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(
      () => (document.body.textContent ?? '').includes('Hôm nay chưa có từ nào để luyện.'),
      'new day empty message',
    )
    assert.equal(practiceState(), null)
  })

  it('after midnight and a re-render, the old-day button practices that date', async () => {
    nowMs = RealDate.parse('2026-12-27T21:59:00Z')
    await renderLog()
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ hôm nay', 'today button')
    nowMs = RealDate.parse('2026-12-27T22:00:00Z')
    await rerenderLogAfterMidnight(act)
    await waitFor(
      () => practiceButton()?.textContent === 'Luyện từ ngày 27/12/2026',
      'old-day button after re-render',
    )
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(() => practiceState() !== null, 'practice navigation')
    const state = practiceState()
    assert.equal(state?.date, '2026-12-27')
    assert.deepEqual(
      state?.lines?.map((line) => line.finnishWord),
      ['talo', 'kissa'],
    )
  })

  it('after midnight, picking another day and then the old day still practices the old day', async () => {
    nowMs = RealDate.parse('2026-12-27T21:59:00Z')
    await renderLog()
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ hôm nay', 'today button')
    nowMs = RealDate.parse('2026-12-27T22:00:00Z')
    await rerenderLogAfterMidnight(act)
    await act(async () => {
      clickDateChip('2026-12-18')
    })
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ ngày 18/12/2026', 'picked old day')
    await act(async () => {
      clickDateChip('2026-12-27')
    })
    await waitFor(
      () => practiceButton()?.textContent === 'Luyện từ ngày 27/12/2026',
      'returned to yesterday',
    )
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(() => practiceState() !== null, 'practice navigation')
    const state = practiceState()
    assert.equal(state?.date, '2026-12-27')
    assert.deepEqual(
      state?.lines?.map((line) => line.finnishWord),
      ['talo', 'kissa'],
    )
  })

  it('after midnight, an empty new day still lets the old day be practiced', async () => {
    nowMs = RealDate.parse('2026-12-27T21:59:00Z')
    await renderLog()
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ hôm nay', 'today button')
    nowMs = RealDate.parse('2026-12-27T22:00:00Z')
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(
      () => (document.body.textContent ?? '').includes('Hôm nay chưa có từ nào để luyện.'),
      'new day empty message',
    )
    await rerenderLogAfterMidnight(act)
    await waitFor(
      () => practiceButton()?.textContent === 'Luyện từ ngày 27/12/2026',
      'old-day button after empty new day',
    )
    await act(async () => {
      practiceButton()?.click()
    })
    await waitFor(() => practiceState() !== null, 'old day still practiceable')
    const state = practiceState()
    assert.equal(state?.date, '2026-12-27')
    assert.deepEqual(
      state?.lines?.map((line) => line.finnishWord),
      ['talo', 'kissa'],
    )
  })

  it('does not drop a practice click when midnight passes while the words are loading', async () => {
    nowMs = RealDate.parse('2026-12-27T21:59:00Z')
    await renderLog()
    await waitFor(() => practiceButton()?.textContent === 'Luyện từ hôm nay', 'today button')
    queryDelayMs = 250
    await act(async () => {
      practiceButton()?.click()
    })
    nowMs = RealDate.parse('2026-12-27T22:00:00Z')
    await waitFor(() => practiceState() !== null, 'practice navigation after midnight during load')
    const state = practiceState()
    assert.equal(state?.date, '2026-12-27')
    assert.deepEqual(
      state?.lines?.map((line) => line.finnishWord),
      ['talo', 'kissa'],
    )
  })
})
