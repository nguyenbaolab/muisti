import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ACTIVE_POOL_SIZE_MAX, ACTIVE_POOL_SIZE_MIN } from './deckLimits.ts'
import {
  updateDeckActivePoolSize,
  type DeckUpdateClient,
} from './updateDeckActivePoolSize.ts'

type Call = { method: string; args: unknown[] }
type Result = { data?: unknown; error?: { message: string } | null }

function fakeClient(result: Result): { client: DeckUpdateClient; calls: Call[] } {
  const calls: Call[] = []

  function builder(): unknown {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: Result) => void) => resolve(result)
          }
          return (...args: unknown[]) => {
            calls.push({ method: String(prop), args })
            return proxy
          }
        },
      },
    )
    return proxy
  }

  const client = {
    from(table: string) {
      calls.push({ method: 'from', args: [table] })
      return builder()
    },
  } as unknown as DeckUpdateClient

  return { client, calls }
}

describe('updateDeckActivePoolSize', () => {
  it('rejects values outside the shared limits without writing', async () => {
    const { client, calls } = fakeClient({ data: { id: 'deck-1' }, error: null })

    const tooSmall = await updateDeckActivePoolSize(client, {
      deckId: 'deck-1',
      ownerId: 'user-1',
      activePoolSize: ACTIVE_POOL_SIZE_MIN - 1,
    })
    const tooBig = await updateDeckActivePoolSize(client, {
      deckId: 'deck-1',
      ownerId: 'user-1',
      activePoolSize: ACTIVE_POOL_SIZE_MAX + 1,
    })

    assert.equal(tooSmall.error, `Nhập số nguyên từ ${ACTIVE_POOL_SIZE_MIN} đến ${ACTIVE_POOL_SIZE_MAX}.`)
    assert.equal(tooBig.error, `Nhập số nguyên từ ${ACTIVE_POOL_SIZE_MIN} đến ${ACTIVE_POOL_SIZE_MAX}.`)
    assert.equal(calls.length, 0)
  })

  it('updates only the owner deck row', async () => {
    const { client, calls } = fakeClient({ data: { id: 'deck-1' }, error: null })

    const result = await updateDeckActivePoolSize(client, {
      deckId: 'deck-1',
      ownerId: 'user-1',
      activePoolSize: 15,
    })

    assert.equal(result.error, null)
    assert.deepEqual(
      calls.map((call) => call.method),
      ['from', 'update', 'eq', 'eq', 'select', 'maybeSingle'],
    )
    assert.deepEqual(calls[0]?.args, ['decks'])
    assert.deepEqual(calls[1]?.args, [{ active_pool_size: 15 }])
    assert.deepEqual(calls[2]?.args, ['id', 'deck-1'])
    assert.deepEqual(calls[3]?.args, ['owner_id', 'user-1'])
  })

  it('returns a save error when RLS or the database rejects the write', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'permission denied' } })

    const result = await updateDeckActivePoolSize(client, {
      deckId: 'deck-1',
      ownerId: 'user-1',
      activePoolSize: 15,
    })

    assert.equal(result.error, 'Không lưu được thay đổi. Thử lại sau.')
  })

  it('returns a save error when no row is updated', async () => {
    const { client } = fakeClient({ data: null, error: null })

    const result = await updateDeckActivePoolSize(client, {
      deckId: 'deck-1',
      ownerId: 'user-1',
      activePoolSize: 15,
    })

    assert.equal(result.error, 'Không lưu được thay đổi. Thử lại sau.')
  })
})
