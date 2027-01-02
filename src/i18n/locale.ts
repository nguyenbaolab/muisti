export type Lang = 'vi' | 'en'

/** BCP 47 tag used for dates and numbers. en-GB writes the day first, like the Vietnamese UI. */
export const LOCALES: Record<Lang, string> = { vi: 'vi-VN', en: 'en-GB' }
