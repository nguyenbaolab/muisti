import { Link } from 'react-router-dom'
import { shortDay } from '../lib/chartFormat'
import {
  FORECAST_RECALL_PERCENT,
  FORECAST_WINDOW_DAYS,
  percentLabel,
  type DeckProgress,
  type ForecastDate,
  type Totals,
} from '../lib/learningProgress'
import type { LearningProgress } from '../lib/learningProgressData'
import { DECK_SESSION_LIMIT } from '../lib/sessionLimits'
import { WeeklyChart } from './WeeklyChart'
import { WordLevelsHelp } from './WordLevelsHelp'

const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
const rule = 'border-[var(--color-border)] dark:border-[var(--color-border-dark)]'
const learnedFill = 'bg-[var(--color-level-learned)] dark:bg-[var(--color-level-learned-dark)]'
const rememberedFill =
  'bg-[var(--color-level-remembered)] dark:bg-[var(--color-level-remembered-dark)]'
const graduatedFill = 'bg-[var(--color-level-graduated)] dark:bg-[var(--color-level-graduated-dark)]'

function forecastLabel(forecast: ForecastDate): string {
  if (forecast.kind === 'done') return 'Đã xong'
  if (forecast.kind === 'beyond') return 'Hơn 3 năm nữa'
  if (forecast.kind === 'date') {
    const [year] = forecast.date.split('-')
    return `${shortDay(forecast.date)}/${year}`
  }
  if (forecast.reason === 'no-recent-study') {
    return `Không học trong ${FORECAST_WINDOW_DAYS} ngày qua`
  }
  if (forecast.reason === 'no-recent-new-words') {
    return `Không có từ mới trong ${FORECAST_WINDOW_DAYS} ngày qua`
  }
  return 'Chưa đủ dữ liệu'
}

function Stat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div>
      <p className={`text-xs ${muted}`}>{label}</p>
      <p className="mt-1 text-xl text-[var(--color-text)] dark:text-[var(--color-text-dark)]">
        {value}
      </p>
      <p className={`mt-1 text-xs ${muted}`}>{note}</p>
    </div>
  )
}

function TotalStats({ totals }: { totals: Totals & { logStart: string } }) {
  const previous = (value: number | undefined) =>
    value === undefined ? '7 ngày trước đó: chưa đủ dữ liệu' : `7 ngày trước đó: ${value}`
  return (
    <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3">
      <Stat
        label="Từ mới, 7 ngày qua"
        value={totals.last7.newWords}
        note={previous(totals.previous7?.newWords)}
      />
      <Stat
        label="Lượt ôn, 7 ngày qua"
        value={totals.last7.reviews}
        note={previous(totals.previous7?.reviews)}
      />
      <Stat
        label="Ngày có học, 30 ngày qua"
        value={totals.studiedDays30}
        note={
          totals.coveredDays30 < 30
            ? `Nhật ký mới có ${totals.coveredDays30} ngày, từ ${shortDay(totals.logStart)}`
            : 'Trong tổng 30 ngày'
        }
      />
    </div>
  )
}

function Swatch({ fill }: { fill: string }) {
  return <span aria-hidden="true" className={`mr-1.5 inline-block size-2.5 rounded-[2px] ${fill}`} />
}

/** The three levels in order, lowest first; each count includes the levels after it. */
function deckLevels(deck: DeckProgress) {
  return [
    { name: 'Đã học', count: deck.started, fill: learnedFill },
    { name: 'Đã nhớ', count: deck.remembered, fill: rememberedFill },
    { name: 'Đã thuộc', count: deck.graduated, fill: graduatedFill },
  ]
}

/** One bar of nested levels: the highest first, then what each lower level adds to it. */
function Meter({ deck }: { deck: DeckProgress }) {
  const share = (part: number) => (deck.total > 0 ? (part / deck.total) * 100 : 0)
  const segments = [
    { fill: graduatedFill, count: deck.graduated },
    { fill: rememberedFill, count: deck.remembered - deck.graduated },
    { fill: learnedFill, count: deck.started - deck.remembered },
  ]
  return (
    <div
      role="img"
      aria-label={deckLevels(deck)
        .map((level) => `${level.name} ${percentLabel(level.count, deck.total)}`)
        .join(', ')}
      className="mt-2 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--color-border)] dark:bg-[var(--color-border-dark)]"
    >
      {segments.map(({ fill, count }) =>
        count > 0 ? (
          <span key={fill} className={fill} style={{ width: `${share(count)}%` }} />
        ) : null,
      )}
    </div>
  )
}

function DeckRow({ deck }: { deck: DeckProgress }) {
  const forecasts = [
    { label: 'Dự kiến học hết từ mới', forecast: deck.allStarted },
    { label: 'Dự kiến nhớ hết', forecast: deck.allRemembered },
    { label: 'Dự kiến thuộc hết', forecast: deck.allGraduated },
  ]
  return (
    <li className={`border-b py-4 last:border-b-0 ${rule}`}>
      <Link
        to={`/decks/${deck.id}`}
        className="inline-flex min-h-[44px] min-w-[44px] items-center break-words font-medium text-[var(--color-text)] no-underline hover:underline dark:text-[var(--color-text-dark)]"
      >
        {deck.name}
      </Link>
      <Meter deck={deck} />
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {deckLevels(deck).map((level) => (
          <span key={level.name}>
            <Swatch fill={level.fill} />
            {level.name} {percentLabel(level.count, deck.total)}
          </span>
        ))}
      </p>
      <details className="text-sm">
        <summary className={`cursor-pointer ${muted}`}>Còn lại và ngày dự kiến</summary>
        <p className={`mt-1 ${muted}`}>
          Còn lại trong {deck.total} từ: {deck.notStarted} từ chưa học, {deck.notRemembered} từ chưa
          nhớ, {deck.notGraduated} từ chưa thuộc
        </p>
        <dl className="mt-2 grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
          {forecasts.map(({ label, forecast }) => (
            <div key={label}>
              <dt className={`text-xs ${muted}`}>{label}</dt>
              <dd className="m-0">{forecastLabel(forecast)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  )
}

export function LearningProgressView({ progress }: { progress: LearningProgress }) {
  const { totals, weeks, decks } = progress
  const { logStart } = totals
  return (
    <>
      {logStart === null ? (
        <p className={`mt-2 text-sm ${muted}`}>
          Chưa có nhật ký học. Ôn một phiên để bắt đầu có số liệu.
        </p>
      ) : (
        <>
          <TotalStats totals={{ ...totals, logStart }} />
          <h3 className="mt-10 mb-2 text-sm font-medium">Từ mới và lượt ôn theo tuần</h3>
          <WeeklyChart weeks={weeks} />
        </>
      )}

      <h3 className="mt-10 mb-0 text-sm font-medium">Deck đang học</h3>
      <WordLevelsHelp />
      {decks.length === 0 ? (
        <p className={`mt-2 text-sm ${muted}`}>Chưa bắt đầu deck nào.</p>
      ) : (
        <ul className="mt-1 list-none p-0">
          {decks.map((deck) => (
            <DeckRow key={deck.id} deck={deck} />
          ))}
        </ul>
      )}

      <details className="mt-4">
        <summary className={`cursor-pointer text-sm ${muted}`}>Cách tính các con số</summary>
        <p className={`mt-2 text-xs ${muted}`}>
          Ngày dự kiến tính từ số ngày học deck trong {FORECAST_WINDOW_DAYS} ngày gần nhất và luật
          thêm từ mới, với số từ mới mỗi ngày áp dụng từ ngày mai. Giả định mỗi ngày học bạn làm trọn phiên ôn (tối đa {DECK_SESSION_LIMIT} từ một
          phiên) và nhớ đúng ngay khoảng {FORECAST_RECALL_PERCENT}% số lần ôn; ôn ít hơn thì sẽ lâu
          hơn. “Nhớ hết” và “thuộc hết” là ngày mà từ nào cũng đã từng đạt mức đó; vài từ vẫn có thể
          quên và cần ôn lại.
        </p>
        <p className={`mt-2 text-xs ${muted}`}>
          Số theo ngày lấy từ nhật ký học (giờ Helsinki), chỉ gồm ôn theo lịch. Mỗi từ tính tối đa một
          lượt mỗi ngày.
        </p>
      </details>
    </>
  )
}
