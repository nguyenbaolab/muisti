export type SaveResult = { error: string | null }

/**
 * Serializes saves so a slower earlier write cannot overwrite a later value.
 * While a save is in flight, only the newest requested value is kept.
 */
export function createLatestWinsSave<T>(save: (value: T) => Promise<SaveResult>) {
  let lastSaved: T | undefined
  let latestRequested: T | undefined
  let lastError: string | null = null
  let chain: Promise<void> = Promise.resolve()

  async function drain(): Promise<void> {
    while (latestRequested !== undefined && latestRequested !== lastSaved) {
      const toSave = latestRequested
      const result = await save(toSave)
      if (result.error) {
        lastError = result.error
        if (latestRequested === toSave) {
          return
        }
        continue
      }
      lastError = null
      lastSaved = toSave
    }
  }

  return {
    getLastSaved(): T | undefined {
      return lastSaved
    },
    setLastSaved(value: T) {
      lastSaved = value
      lastError = null
    },
    request(value: T): Promise<SaveResult & { applied: T | undefined }> {
      latestRequested = value
      const run = chain.then(async () => {
        await drain()
        if (latestRequested !== undefined && latestRequested !== lastSaved) {
          return { error: lastError ?? 'save_failed', applied: lastSaved }
        }
        return { error: null, applied: lastSaved }
      })
      chain = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
  }
}
