import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { axisMax } from '../lib/chartFormat.ts'
import type { LearningProgress } from '../lib/learningProgressData.ts'
import { LearningProgressView } from './LearningProgressView.tsx'

function render(progress: LearningProgress): string {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(LearningProgressView, { progress })),
  )
}

const emptyTotals = {
  logStart: null,
  last7: { newWords: 0, reviews: 0 },
  previous7: null,
  studiedDays30: 0,
  coveredDays30: 0,
}

const deck = {
  id: 'd1',
  name: 'Ruoka',
  total: 200,
  started: 80,
  graduated: 24,
  notStarted: 120,
  notGraduated: 176,
}

describe('LearningProgressView', () => {
  it('says there is not enough data instead of giving a date', () => {
    const unknown = { kind: 'unknown', reason: 'not-enough-data' } as const
    const html = render({
      totals: emptyTotals,
      weeks: [],
      decks: [{ ...deck, allStarted: unknown, allGraduated: unknown }],
    })
    assert.equal(html.match(/Chưa đủ dữ liệu/g)?.length, 2)
    assert.match(html, /Chưa có nhật ký học/)
    assert.match(html, /Đã thuộc 12%/)
    assert.match(html, /Đã bắt đầu học 40%/)
    assert.match(html, /120 từ chưa học, 176 từ chưa\s+thuộc/)
  })

  it('labels forecast dates as expected ones and leaves a missing previous week blank', () => {
    const html = render({
      totals: {
        logStart: '2026-12-19',
        last7: { newWords: 21, reviews: 90 },
        previous7: null,
        studiedDays30: 9,
        coveredDays30: 12,
      },
      weeks: [{ weekStart: '2026-12-28', partial: true, newWords: 21, reviews: 90 }],
      decks: [
        {
          ...deck,
          allStarted: { kind: 'date', date: '2027-02-14' },
          allGraduated: { kind: 'beyond' },
        },
      ],
    })
    assert.match(html, /Dự kiến học hết từ mới<\/dt><dd class="m-0">14\/02\/2027/)
    assert.match(html, /Hơn 3 năm nữa/)
    assert.equal(html.match(/7 ngày trước đó: chưa đủ dữ liệu/g)?.length, 2)
    assert.match(html, /Nhật ký mới có 12 ngày, từ 19\/12/)
    assert.match(html, /aria-label="Tuần từ 28\/12: 21 từ mới, 90 lượt ôn"/)
  })

  it('rounds the chart axis to numbers whose half is round too', () => {
    assert.deepEqual([0, 7, 90, 130, 301].map(axisMax), [2, 8, 100, 160, 400])
  })
})
