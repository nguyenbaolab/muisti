import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createLatestWinsSave } from './latestWinsSave.ts'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('createLatestWinsSave', () => {
  it('writes the latest value after a slower earlier save finishes', async () => {
    const writes: number[] = []
    const first = deferred<{ error: string | null }>()
    const save = async (value: number) => {
      writes.push(value)
      if (value === 25) return first.promise
      return { error: null }
    }

    const saver = createLatestWinsSave(save)
    saver.setLastSaved(20)

    const firstRequest = saver.request(25)
    await Promise.resolve()
    const secondRequest = saver.request(30)
    first.resolve({ error: null })

    const [firstResult, secondResult] = await Promise.all([firstRequest, secondRequest])

    assert.deepEqual(writes, [25, 30])
    assert.equal(saver.getLastSaved(), 30)
    assert.equal(firstResult.error, null)
    assert.equal(secondResult.error, null)
    assert.equal(secondResult.applied, 30)
  })

  it('keeps the last saved value when the newest save fails', async () => {
    const saver = createLatestWinsSave(async (value: number) => {
      if (value === 18) return { error: 'Không lưu được thay đổi. Thử lại sau.' }
      return { error: null }
    })
    saver.setLastSaved(20)

    const result = await saver.request(18)

    assert.equal(result.error, 'Không lưu được thay đổi. Thử lại sau.')
    assert.equal(result.applied, 20)
    assert.equal(saver.getLastSaved(), 20)
  })
})
