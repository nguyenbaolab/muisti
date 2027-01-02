import { m, setLang, useLang } from '../i18n'

/** Switches between Vietnamese and English. It is labelled with the language it switches to. */
export function LanguageToggle() {
  const lang = useLang()
  const t = m().language

  return (
    <button
      type="button"
      lang={t.otherLang}
      onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
      className="min-w-[44px] rounded-base border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-text)] hover:bg-[var(--color-surface)] dark:border-[var(--color-border-dark)] dark:text-[var(--color-text-dark)] dark:hover:bg-[var(--color-surface-dark)]"
      aria-label={t.switchTo}
      title={t.switchTo}
    >
      {t.short}
    </button>
  )
}
