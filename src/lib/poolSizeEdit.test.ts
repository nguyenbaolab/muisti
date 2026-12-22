import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseActivePoolSizeDraft } from './deckLimits.ts'
import { shouldSavePoolSizeOnChange } from './poolSizeEdit.ts'
import { createLatestWinsSave } from './latestWinsSave.ts'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('pool size edit commits', () => {
  it('does not save typed prefixes of out-of-range values', () => {
    assert.equal(shouldSavePoolSizeOnChange('20', '1'), false)
    assert.equal(shouldSavePoolSizeOnChange('1', '10'), false)
    assert.equal(shouldSavePoolSizeOnChange('10', '100'), false)
    assert.equal(parseActivePoolSizeDraft('100'), null)

    assert.equal(shouldSavePoolSizeOnChange('1', '10'), false)
    assert.equal(shouldSavePoolSizeOnChange('10', '105'), false)
    assert.equal(parseActivePoolSizeDraft('105'), null)

    assert.equal(shouldSavePoolSizeOnChange('20', '3'), false)
    assert.equal(shouldSavePoolSizeOnChange('3', '30'), false)
    assert.equal(shouldSavePoolSizeOnChange('30', '300'), false)
    assert.equal(parseActivePoolSizeDraft('300'), null)
  })

  it('saves spinner steps immediately', () => {
    assert.equal(shouldSavePoolSizeOnChange('20', '21'), true)
    assert.equal(shouldSavePoolSizeOnChange('21', '20'), true)
  })

  it('writes 20 after spinner up then down before the first save returns', async () => {
    const writes: number[] = []
    const first = deferred<{ error: string | null }>()
    const save = async (value: number) => {
      writes.push(value)
      if (value === 21) return first.promise
      return { error: null }
    }

    const saver = createLatestWinsSave(save)
    saver.setLastSaved(20)

    assert.equal(shouldSavePoolSizeOnChange('20', '21'), true)
    const firstRequest = saver.request(21)
    await Promise.resolve()

    assert.equal(shouldSavePoolSizeOnChange('21', '20'), true)
    const secondRequest = saver.request(20)
    first.resolve({ error: null })

    const [firstResult, secondResult] = await Promise.all([firstRequest, secondRequest])

    assert.deepEqual(writes, [21, 20])
    assert.equal(saver.getLastSaved(), 20)
    assert.equal(firstResult.error, null)
    assert.equal(secondResult.error, null)
    assert.equal(secondResult.applied, 20)
  })
})
