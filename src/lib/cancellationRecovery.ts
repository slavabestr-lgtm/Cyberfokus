// Отмена выполняется только по явному действию. Восстановление только читает результат.
const prefix = 'cyberfocus:cancellation:v1:'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export type Refund = { booking_id: string; refund_kopecks: number; refund_percent: 75 | 100; success: true }
export type RpcResult = { data: unknown; error: { message: string } | null }
export type CancellationOutcome =
  | { kind: 'confirmed'; refund: Refund }
  | { kind: 'pending' }
  | { kind: 'rejected'; message: string }
  | { kind: 'storage_failed' }

const keyFor = (userId: string, bookingId: string) => prefix + JSON.stringify([userId, bookingId])

export function pendingCancellationIds(storage: StorageLike, userId: string): string[] {
  const result = new Set<string>()
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(prefix)) continue
    try {
      const params = JSON.parse(key.slice(prefix.length))
      if (Array.isArray(params) && params.length === 2 && params[0] === userId &&
          typeof params[1] === 'string' && uuid.test(params[1]) && storage.getItem(key) === 'pending') {
        result.add(params[1])
      }
    } catch { /* Повреждённые записи не обрабатываем. */ }
  }
  return [...result]
}

export function forgetCancellation(storage: StorageLike, userId: string, bookingId: string) {
  try { storage.removeItem(keyFor(userId, bookingId)) } catch { /* Повторная проверка не возвращает деньги. */ }
}

export function confirmedRefund(raw: unknown, bookingId: string): Refund | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<Refund>
  if (data.success !== true || data.booking_id !== bookingId ||
      typeof data.refund_kopecks !== 'number' || !Number.isSafeInteger(data.refund_kopecks) || data.refund_kopecks < 0 ||
      (data.refund_percent !== 75 && data.refund_percent !== 100)) return null
  return data as Refund
}

export async function recoverCancellation(bookingId: string, status: () => PromiseLike<RpcResult>): Promise<Refund | null> {
  try {
    const result = await status()
    return result.error ? null : confirmedRefund(result.data, bookingId)
  } catch { return null }
}

export async function submitCancellation(args: {
  storage: StorageLike; userId: string; bookingId: string;
  cancel: () => PromiseLike<RpcResult>; status: () => PromiseLike<RpcResult>;
}): Promise<CancellationOutcome> {
  const { storage, userId, bookingId, cancel, status } = args
  let wasPending = false
  try {
    if (!uuid.test(bookingId)) return { kind: 'rejected', message: 'INVALID_BOOKING_ID' }
    const key = keyFor(userId, bookingId)
    wasPending = storage.getItem(key) === 'pending'
    storage.setItem(key, 'pending')
  } catch { return { kind: 'storage_failed' } }

  // Повторное нажатие сначала уточняет результат предыдущей попытки.
  if (wasPending) {
    const recovered = await recoverCancellation(bookingId, status)
    if (recovered) return { kind: 'confirmed', refund: recovered }
  }
  let errorMessage = ''
  try {
    const result = await cancel()
    if (!result.error) {
      const refund = confirmedRefund(result.data, bookingId)
      if (refund) return { kind: 'confirmed', refund }
    } else errorMessage = result.error.message
  } catch { /* Сервер мог завершить операцию до обрыва связи. */ }

  const recovered = await recoverCancellation(bookingId, status)
  if (recovered) return { kind: 'confirmed', refund: recovered }
  // Только явный отказ сервера на первой попытке снимает отметку.
  // BOOKING_NOT_AVAILABLE неоднозначен: бронь могла быть уже отменена.
  if (!wasPending && /^(CANCELLATION_TOO_LATE|BOOKING_ALREADY_COMPLETED|AUTH_REQUIRED|ACCESS_DENIED|PAYMENT_INVALID|WALLET_NOT_FOUND)$/.test(errorMessage)) {
    forgetCancellation(storage, userId, bookingId)
    return { kind: 'rejected', message: errorMessage }
  }
  return { kind: 'pending' }
}
