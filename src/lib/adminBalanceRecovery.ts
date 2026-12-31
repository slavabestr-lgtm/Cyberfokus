export interface AdjustmentPayload {
  adminId: string
  userId: string
  amountKopecks: number
  reason: string
}

export interface PendingAdjustment {
  requestId: string
  fingerprint: string
}

export interface AdjustmentReceipt {
  success: true
  request_id: string
  actor_id: string
  user_id: string
  amount_kopecks: number
  balance_before: number
  balance_after: number
  transaction_id: string
  reason: string
  created_at: string
}

type AdjustmentStorage = Pick<
  Storage, 'getItem' | 'setItem' | 'removeItem'
>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Convert amounts without floating-point rounding.
export function parseAdjustmentAmount(value: string): number | null {
  const match = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(value.trim())

  if (!match) return null

  const amount = Number(match[1]) * 100
    + Number((match[2] ?? '').padEnd(2, '0'))

  return amount >= 1 && amount <= 1000000 ? amount : null
}

export function validAdjustmentReason(reason: string): boolean {
  const value = reason.trim()
  const length = Array.from(value).length
  return length >= 1 && length <= 300 && !value.includes('\0')
}

function storageKey(adminId: string, userId: string) {
  return `cyberfocus:admin-balance:v1:${adminId}:${userId}`
}

// Store a fingerprint rather than the reason or amount.
export async function adjustmentFingerprint(payload: AdjustmentPayload) {
  const bytes = new TextEncoder().encode(JSON.stringify([
    payload.adminId,
    payload.userId,
    payload.amountKopecks,
    payload.reason.trim(),
  ]))

  const digest = await crypto.subtle.digest('SHA-256', bytes)

  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function readPendingAdjustment(
  storage: AdjustmentStorage,
  adminId: string,
  userId: string
): PendingAdjustment | null {
  const raw = storage.getItem(storageKey(adminId, userId))

  if (raw === null) return null

  if (raw.length > 1024) throw new Error('INVALID_PENDING')

  const value = JSON.parse(raw)

  if (!value || typeof value.requestId !== 'string'
      || !UUID.test(value.requestId)
      || typeof value.fingerprint !== 'string'
      || !/^[0-9a-f]{64}$/.test(value.fingerprint)) {
    throw new Error('INVALID_PENDING')
  }

  return value
}

export async function preparePendingAdjustment(
  storage: AdjustmentStorage,
  payload: AdjustmentPayload
) {
  if (!UUID.test(payload.adminId)
      || !UUID.test(payload.userId)
      || !Number.isSafeInteger(payload.amountKopecks)
      || payload.amountKopecks === 0
      || Math.abs(payload.amountKopecks) > 1000000
      || !validAdjustmentReason(payload.reason)) {
    throw new Error('INVALID_PAYLOAD')
  }

  const fingerprint = await adjustmentFingerprint(payload)
  const existing = readPendingAdjustment(
    storage, payload.adminId, payload.userId
  )

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw new Error('PENDING_PAYLOAD_MISMATCH')
    }
    return { pending: existing, existing: true }
  }

  const pending = {
    requestId: crypto.randomUUID(),
    fingerprint,
  }

  storage.setItem(
    storageKey(payload.adminId, payload.userId),
    JSON.stringify(pending)
  )

  const saved = readPendingAdjustment(
    storage, payload.adminId, payload.userId
  )

  if (!saved || saved.requestId !== pending.requestId
      || saved.fingerprint !== fingerprint) {
    throw new Error('STORAGE_FAILED')
  }

  return { pending, existing: false }
}

export function forgetPendingAdjustment(
  storage: AdjustmentStorage,
  adminId: string,
  userId: string,
  pending: PendingAdjustment
) {
  const current = readPendingAdjustment(storage, adminId, userId)

  if (current?.requestId === pending.requestId
      && current.fingerprint === pending.fingerprint) {
    storage.removeItem(storageKey(adminId, userId))
  }
}

export async function confirmedAdjustment(
  data: unknown,
  pending: PendingAdjustment,
  adminId: string,
  userId: string
): Promise<AdjustmentReceipt | null> {
  if (!data || typeof data !== 'object') return null

  const r = data as AdjustmentReceipt

  if (r.success !== true
      || r.request_id !== pending.requestId
      || r.actor_id !== adminId
      || r.user_id !== userId
      || !Number.isSafeInteger(r.amount_kopecks)
      || r.amount_kopecks === 0
      || Math.abs(r.amount_kopecks) > 1000000
      || !Number.isSafeInteger(r.balance_before)
      || !Number.isSafeInteger(r.balance_after)
      || r.balance_before < 0
      || r.balance_after < 0
      || r.balance_after - r.balance_before !== r.amount_kopecks
      || typeof r.transaction_id !== 'string'
      || !UUID.test(r.transaction_id)
      || typeof r.reason !== 'string'
      || !validAdjustmentReason(r.reason)
      || typeof r.created_at !== 'string'
      || !Number.isFinite(Date.parse(r.created_at))) {
    return null
  }

  const fingerprint = await adjustmentFingerprint({
    adminId,
    userId,
    amountKopecks: r.amount_kopecks,
    reason: r.reason,
  })

  return fingerprint === pending.fingerprint ? r : null
}