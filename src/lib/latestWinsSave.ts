export type SaveResult = { error: string | null }

/**
 * Serializes saves so a slower earlier write cannot overwrite a later value.
 * While a save is in flight, only the newest requested value is kept.
 */
export function createLatestWinsSave<T>(save: (value: T) => Promise<SaveResult>) {
  let lastSaved: T | undefined
  let latestRequested: T | undefined
  // The failed result itself, not its text: the message may be built when it is read.
  let failed: SaveResult | null = null
  let chain: Promise<void> = Promise.resolve()

  async function drain(): Promise<void> {
    while (latestRequested !== undefined && latestRequested !== lastSaved) {
      const toSave = latestRequested
      const result = await save(toSave)
      if (result.error) {
        failed = result
        if (latestRequested === toSave) {
          return
        }
        continue
      }
      failed = null
      lastSaved = toSave
    }
  }

  return {
    getLastSaved(): T | undefined {
      return lastSaved
    },
    setLastSaved(value: T) {
      lastSaved = value
      failed = null
    },
    request(value: T): Promise<SaveResult & { applied: T | undefined }> {
      latestRequested = value
      const run = chain.then(async () => {
        await drain()
        if (latestRequested !== undefined && latestRequested !== lastSaved) {
          const failure = failed
          return {
            get error() {
              return failure?.error ?? 'save_failed'
            },
            applied: lastSaved,
          }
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
