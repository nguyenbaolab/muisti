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

const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
const rule = 'border-[var(--color-border)] dark:border-[var(--color-border-dark)]'
const graduatedFill = 'bg-[var(--color-success)] dark:bg-[var(--color-success-dark)]'
const learningFill = 'bg-[var(--color-accent)]/60 dark:bg-[var(--color-accent-dark)]/75'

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

function Meter({ deck }: { deck: DeckProgress }) {
  const share = (part: number) => (deck.total > 0 ? (part / deck.total) * 100 : 0)
  return (
    <div
      role="img"
      aria-label={`Đã thuộc ${percentLabel(deck.graduated, deck.total)}, đã bắt đầu học ${percentLabel(deck.started, deck.total)}`}
      className="mt-2 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--color-border)] dark:bg-[var(--color-border-dark)]"
    >
      {deck.graduated > 0 ? (
        <span className={graduatedFill} style={{ width: `${share(deck.graduated)}%` }} />
      ) : null}
      {deck.started > deck.graduated ? (
        <span className={learningFill} style={{ width: `${share(deck.started - deck.graduated)}%` }} />
      ) : null}
    </div>
  )
}

function DeckRow({ deck }: { deck: DeckProgress }) {
  return (
    <li className={`border-b py-4 last:border-b-0 ${rule}`}>
      <Link
        to={`/decks/${deck.id}`}
        className="break-words font-medium text-[var(--color-text)] no-underline hover:underline dark:text-[var(--color-text-dark)]"
      >
        {deck.name}
      </Link>
      <Meter deck={deck} />
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>
          <Swatch fill={graduatedFill} />
          Đã thuộc {percentLabel(deck.graduated, deck.total)}
        </span>
        <span>
          <Swatch fill={learningFill} />
          Đã bắt đầu học {percentLabel(deck.started, deck.total)}
        </span>
      </p>
      <p className={`mt-1 text-sm ${muted}`}>
        Còn lại trong {deck.total} từ: {deck.notStarted} từ chưa học, {deck.notGraduated} từ chưa
        thuộc
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className={`text-xs ${muted}`}>Dự kiến học hết từ mới</dt>
          <dd className="m-0">{forecastLabel(deck.allStarted)}</dd>
        </div>
        <div>
          <dt className={`text-xs ${muted}`}>Dự kiến thuộc hết</dt>
          <dd className="m-0">{forecastLabel(deck.allGraduated)}</dd>
        </div>
      </dl>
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
      {decks.length === 0 ? (
        <p className={`mt-2 text-sm ${muted}`}>Chưa bắt đầu deck nào.</p>
      ) : (
        <ul className="mt-1 list-none p-0">
          {decks.map((deck) => (
            <DeckRow key={deck.id} deck={deck} />
          ))}
        </ul>
      )}

      <p className={`mt-6 text-xs ${muted}`}>
        Ngày dự kiến tính từ số ngày học deck trong {FORECAST_WINDOW_DAYS} ngày gần nhất và luật
        thêm từ mới. Giả định mỗi ngày học bạn làm trọn phiên ôn (tối đa {DECK_SESSION_LIMIT} từ một
        phiên) và nhớ đúng ngay khoảng {FORECAST_RECALL_PERCENT}% số lần ôn; ôn ít hơn thì sẽ lâu
        hơn. “Thuộc hết” là ngày mà từ nào cũng đã từng đạt mức Đã thuộc; vài từ vẫn có thể quên và
        cần ôn lại.
      </p>
      <p className={`mt-2 text-xs ${muted}`}>
        Số theo ngày lấy từ nhật ký học (giờ Helsinki), chỉ gồm ôn theo lịch. Mỗi từ tính tối đa một
        lượt mỗi ngày.
      </p>
    </>
  )
}
