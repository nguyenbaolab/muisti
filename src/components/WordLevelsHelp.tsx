import { FORECAST_MIN_DATA_DAYS, FORECAST_WINDOW_DAYS } from '../lib/learningProgress'
import { GRADUATED_INTERVAL_DAYS, REMEMBERED_INTERVAL_DAYS } from '../lib/wordLevels'
import { m } from '../i18n'

const muted = 'text-[var(--color-text-muted)] dark:text-[var(--color-text-muted-dark)]'
const rule = 'border-[var(--color-border)] dark:border-[var(--color-border-dark)]'

/**
 * Plain-language help for the three word levels. The example intervals (4, 11 and 31 days) are
 * what the scheduler gives a new word answered right first time three times in a row;
 * wordLevels.test.ts checks them against srs.ts.
 */
export function WordLevelsHelp() {
  const t = m().levels

  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer py-1 text-[var(--color-accent)] dark:text-[var(--color-accent-dark)]">
        {t.title}
      </summary>
      <div className={`mt-2 space-y-3 border-l-2 pl-3 ${rule}`}>
        <p>{t.intro}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>{t.startedTerm}</strong>
            {t.started}
          </li>
          <li>
            <strong>{t.rememberedTerm}</strong>
            {t.remembered(REMEMBERED_INTERVAL_DAYS)}
          </li>
          <li>
            <strong>{t.masteredTerm}</strong>
            {t.mastered(GRADUATED_INTERVAL_DAYS)}
          </li>
        </ul>
        <p>{t.nested}</p>
        <p>
          <strong>{t.exampleTerm}</strong>
          {t.example}
        </p>
        <p>
          <strong>{t.dropTerm}</strong>
          {t.drop}
        </p>
        <p>
          <strong>{t.forecastTerm}</strong>
          {t.forecast(FORECAST_WINDOW_DAYS, FORECAST_MIN_DATA_DAYS)}
        </p>
        <p>{t.noDate(FORECAST_WINDOW_DAYS)}</p>
        <p className={muted}>{t.convention(GRADUATED_INTERVAL_DAYS)}</p>
      </div>
    </details>
  )
}
