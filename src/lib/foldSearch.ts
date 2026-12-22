/**
 * Accent-insensitive search folding for the study log.
 *
 * NFC then NFD so composed and decomposed input compare equal. Combining marks
 * are dropped, so Vietnamese tones and Finnish ä/ö match plain a/o. đ/Đ do not
 * decompose, so they are mapped to d/D before lowercasing.
 */
export function foldSearchText(value: string): string {
  return value
    .normalize('NFC')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
}

/** True when the folded query is empty or is a substring of the folded haystack. */
export function foldedIncludes(haystack: string, query: string): boolean {
  const needle = foldSearchText(query).trim()
  if (!needle) return true
  return foldSearchText(haystack).includes(needle)
}
