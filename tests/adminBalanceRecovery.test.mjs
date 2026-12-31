import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseAdjustmentAmount,
  validAdjustmentReason,
  preparePendingAdjustment,
  readPendingAdjustment,
  forgetPendingAdjustment,
  confirmedAdjustment
} from '../src/lib/adminBalanceRecovery.ts'

const adminId = '11111111-1111-4111-8111-111111111111'
const userId = '22222222-2222-4222-8222-222222222222'
const otherId = '33333333-3333-4333-8333-333333333333'

const payload = {
  adminId,
  userId,
  amountKopecks: 12345,
  reason: 'Test adjustment'
}

function memory() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
    values
  }
}

function receipt(pending) {
  return {
    success: true,
    request_id: pending.requestId,
    actor_id: adminId,
    user_id: userId,
    amount_kopecks: 12345,
    balance_before: 52000,
    balance_after: 64345,
    transaction_id: otherId,
    reason: payload.reason,
    created_at: '2026-12-30T00:00:00Z'
  }
}

test('Money converted to exact kopecks', () => {
  assert.equal(parseAdjustmentAmount('0.01'), 1)
  assert.equal(parseAdjustmentAmount('123,45'), 12345)
  assert.equal(parseAdjustmentAmount('10000'), 1000000)
})

test('Invalid amounts rejected', () => {
  for (const value of [
    '', '0', '-1', '1e2', '1.234',
    '10000.01', '100000', 'NaN'
  ]) {
    assert.equal(parseAdjustmentAmount(value), null)
  }
})

test('Reason validation', () => {
  assert.equal(validAdjustmentReason('   '), false)
  assert.equal(validAdjustmentReason('x'.repeat(301)), false)
  assert.equal(validAdjustmentReason('test'), true)
})

test('Invalid payload rejected before storage', async () => {
  const storage = memory()
  await assert.rejects(
    preparePendingAdjustment(storage, {
      ...payload, amountKopecks: 0
    }),
    /INVALID_PAYLOAD/
  )
  assert.equal(storage.values.size, 0)
})

test('Pending marker saved without raw payload', async () => {
  const storage = memory()
  const { pending } = await preparePendingAdjustment(storage, payload)

  assert.deepEqual(
    readPendingAdjustment(storage, adminId, userId),
    pending
  )

  const raw = [...storage.values.values()][0]
  assert.equal(raw.includes(payload.reason), false)
  assert.equal(Object.keys(JSON.parse(raw)).length, 2)
})

test('Repeated request keeps same ID', async () => {
  const storage = memory()
  const first = await preparePendingAdjustment(storage, payload)
  const second = await preparePendingAdjustment(storage, payload)
  assert.equal(first.pending.requestId, second.pending.requestId)
  assert.equal(second.existing, true)
})

test('Changed amount or reason blocked', async () => {
  const storage = memory()
  await preparePendingAdjustment(storage, payload)

  for (const modified of [
    { ...payload, amountKopecks: 100 },
    { ...payload, reason: 'Changed reason' }
  ]) {
    await assert.rejects(
      preparePendingAdjustment(storage, modified),
      /PENDING_PAYLOAD_MISMATCH/
    )
  }
})

test('Account and target isolation', async () => {
  const storage = memory()
  await preparePendingAdjustment(storage, payload)
  assert.equal(readPendingAdjustment(storage, otherId, userId), null)
  assert.equal(readPendingAdjustment(storage, adminId, otherId), null)
})

test('Storage failure blocks preparation', async () => {
  const storage = memory()
  storage.setItem = () => { throw Error('Storage denied') }

  await assert.rejects(
    preparePendingAdjustment(storage, payload)
  )
})

test('Valid server receipt accepted', async () => {
  const storage = memory()
  const { pending } = await preparePendingAdjustment(storage, payload)
  const result = receipt(pending)

  assert.deepEqual(
    await confirmedAdjustment(result, pending, adminId, userId),
    result
  )
})

test('Incorrect server receipts rejected', async () => {
  const storage = memory()
  const { pending } = await preparePendingAdjustment(storage, payload)
  const result = receipt(pending)

  for (const modified of [
    { ...result, success: false },
    { ...result, request_id: otherId },
    { ...result, actor_id: otherId },
    { ...result, user_id: otherId },
    { ...result, balance_after: 1 },
    { ...result, reason: 'Wrong reason' },
    { ...result, transaction_id: 'invalid' }
  ]) {
    assert.equal(
      await confirmedAdjustment(modified, pending, adminId, userId),
      null
    )
  }
})

test('Only matching pending marker removed', async () => {
  const storage = memory()
  const { pending } = await preparePendingAdjustment(storage, payload)

  forgetPendingAdjustment(storage, adminId, userId, {
    ...pending, requestId: otherId
  })
  assert.ok(readPendingAdjustment(storage, adminId, userId))

  forgetPendingAdjustment(storage, adminId, userId, pending)
  assert.equal(readPendingAdjustment(storage, adminId, userId), null)
})