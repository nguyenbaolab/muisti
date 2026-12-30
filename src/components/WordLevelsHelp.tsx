import { FORECAST_MIN_DATA_DAYS, FORECAST_WINDOW_DAYS } from '../lib/learningProgress'
import { GRADUATED_INTERVAL_DAYS, REMEMBERED_INTERVAL_DAYS } from '../lib/wordLevels'

const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
const rule = 'border-[var(--color-border)] dark:border-[var(--color-border-dark)]'

/**
 * Plain-language help for the three word levels. The example intervals (4, 11 and 31 days) are
 * what the scheduler gives a new word answered right first time three times in a row;
 * wordLevels.test.ts checks them against srs.ts.
 */
export function WordLevelsHelp() {
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer py-1 text-[var(--color-accent)] dark:text-[var(--color-accent-dark)]">
        Đã học, đã nhớ, đã thuộc là gì?
      </summary>
      <div className={`mt-2 space-y-3 border-l-2 pl-3 ${rule}`}>
        <p>
          Mỗi lần bạn ôn một từ, app hẹn ngày gặp lại từ đó. Bạn nhớ càng tốt thì hẹn càng xa. Ba
          mức dưới đây dựa vào khoảng cách đó:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Đã học</strong>: bạn đã bắt đầu học từ này, hẹn gần hay xa đều được tính.
          </li>
          <li>
            <strong>Đã nhớ</strong>: lần ôn tiếp theo được hẹn cách từ {REMEMBERED_INTERVAL_DAYS}{' '}
            ngày trở lên.
          </li>
          <li>
            <strong>Đã thuộc</strong>: lần ôn tiếp theo được hẹn cách từ {GRADUATED_INTERVAL_DAYS}{' '}
            ngày trở lên.
          </li>
        </ul>
        <p>
          Mức sau nằm trong mức trước: từ đã thuộc cũng được tính là đã nhớ và đã học. Vì vậy ba số
          phần trăm không cộng lại với nhau.
        </p>
        <p>
          <strong>Ví dụ:</strong> bạn học một từ mới và lần nào cũng trả lời đúng ngay. Sau lần đầu,
          app hẹn 4 ngày nữa (Đã học). Ôn đúng lần nữa, hẹn 11 ngày (Đã nhớ). Đúng thêm lần nữa, hẹn
          31 ngày (Đã thuộc).
        </p>
        <p>
          <strong>Vì sao từ có thể tụt mức?</strong> Khi ôn theo lịch, nếu bạn trả lời sai cùng một từ 2
          lần trở lên, app coi là bạn đã quên và hẹn lại sau 1 ngày. Khi đó từ này quay về mức Đã
          học, rồi lên lại khi bạn nhớ được. Chuyện này bình thường, nên phần trăm đã nhớ và đã thuộc
          có lúc giảm.
        </p>
        <p>
          <strong>Ngày dự kiến</strong> tính theo nhịp học của bạn trong {FORECAST_WINDOW_DAYS} ngày
          gần nhất (không tính hôm nay): học đều hơn thì ngày sớm lại, nghỉ nhiều thì ngày lùi ra.
          Deck cần ít nhất {FORECAST_MIN_DATA_DAYS} ngày dữ liệu thì mới có ngày. Đây chỉ là ước
          lượng.
        </p>
        <p>
          Nếu {FORECAST_WINDOW_DAYS} ngày qua bạn không học deck, app không đưa ra ngày mà ghi “Không
          học trong {FORECAST_WINDOW_DAYS} ngày qua”. Nếu deck còn từ chưa học mà trong thời gian đó
          không có từ mới nào, app ghi “Không có từ mới trong {FORECAST_WINDOW_DAYS} ngày qua”. Mục
          đã đạt vẫn ghi “Đã xong”.
        </p>
        <p className={muted}>
          Mốc {GRADUATED_INTERVAL_DAYS} ngày là quy ước (giống mức “mature” của Anki), không bảo đảm
          bạn sẽ nhớ từ đó mãi.
        </p>
      </div>
    </details>
  )
}
