
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  parseAdjustmentAmount,
  validAdjustmentReason,
  readPendingAdjustment,
  preparePendingAdjustment,
  forgetPendingAdjustment,
  confirmedAdjustment,
  type PendingAdjustment,
} from '../lib/adminBalanceRecovery'

interface Props {
  adminId: string
  userId: string
  username: string
  balanceKopecks: number | string | null
  onAdjusted: () => void
}

const errors: Record<string, string> = {
  INVALID_AMOUNT: 'Некорректная сумма.',
  INVALID_REASON: 'Некорректная причина.',
  INSUFFICIENT_FUNDS: 'Недостаточно средств на балансе.',
  TARGET_NOT_ALLOWED: 'Изменение этого баланса запрещено.',
  WALLET_NOT_FOUND: 'Кошелёк не найден.',
  BALANCE_LIMIT_EXCEEDED: 'Превышен допустимый баланс.',
  ACCESS_DENIED: 'Недостаточно прав.',
}

const format = (kopecks: number) =>
  new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
  }).format(kopecks / 100)

export function AdminBalanceAdjustment({
  adminId,
  userId,
  username,
  balanceKopecks,
  onAdjusted,
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const [mode, setMode] = useState<'credit' | 'debit'>('credit')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<PendingAdjustment | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)

  const inFlight = useRef(false)
  const mounted = useRef(false)
  const onAdjustedRef = useRef(onAdjusted)

  useEffect(() => {
    onAdjustedRef.current = onAdjusted
  }, [onAdjusted])

  const isCurrentAccount = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    return mounted.current && data.session?.user.id === adminId
  }, [adminId])

  // Подтверждаем результат только после проверки ответа сервера.
  const finish = useCallback(async (
    data: unknown,
    marker: PendingAdjustment
  ) => {
    const receipt = await confirmedAdjustment(
      data, marker, adminId, userId
    )

    if (!receipt || !await isCurrentAccount()) return false

    try {
      forgetPendingAdjustment(localStorage, adminId, userId, marker)
      setPending(readPendingAdjustment(localStorage, adminId, userId))
      setMessage('Операция успешно подтверждена.')
      setSuccess(true)
      setAmount('')
      setReason('')
    } catch {
      setBlocked(true)
      setMessage('Операция подтверждена, но не удалось очистить локальную отметку.')
    }

    onAdjustedRef.current()
    return true
  }, [adminId, userId, isCurrentAccount])

  const checkStatus = useCallback(async () => {
    if (!mounted.current || inFlight.current) return

    inFlight.current = true

    try {
      const marker = readPendingAdjustment(
        localStorage, adminId, userId
      )

      setPending(marker)
      setReady(true)

      if (!marker) return

      setExpanded(true)
      setBusy(true)

      if (!await isCurrentAccount()) return

      const { data, error } = await supabase.rpc(
        'admin_get_balance_adjustment_status',
        { p_request_id: marker.requestId }
      )

      if (!error) await finish(data, marker)
    } catch {
      if (mounted.current) {
        setMessage('Не удалось проверить результат. Повторим проверку позже.')
      }
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }, [adminId, userId, finish, isCurrentAccount])

  // Восстановление после перезагрузки и потери связи.
  useEffect(() => {
    mounted.current = true

    void checkStatus()

    const timer = window.setInterval(checkStatus, 15000)
    const refresh = () => { void checkStatus() }

    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)

    return () => {
      mounted.current = false
      window.clearInterval(timer)
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [checkStatus])

  const kopecks = parseAdjustmentAmount(amount)
  const balance = Number(balanceKopecks)
  const validBalance = balanceKopecks !== null
    && Number.isSafeInteger(balance)
    && balance >= 0

  const submit = async () => {
    if (
      inFlight.current || blocked || !ready ||
      kopecks === null || !validBalance ||
      !validAdjustmentReason(reason)
    ) return

    if (!pending && mode === 'debit' && kopecks > balance) {
      setSuccess(false)
      setMessage('Недостаточно средств на балансе.')
      return
    }

    const signedAmount = mode === 'credit' ? kopecks : -kopecks

    if (!window.confirm(
      `${mode === 'credit' ? 'Начислить' : 'Списать'} ${format(kopecks)}?\n\n` +
      `Пользователь: ${username}\nПричина: ${reason.trim()}\n\n` +
      'Операция будет сохранена в финансовой истории.'
    )) return

    inFlight.current = true
    setBusy(true)
    setSuccess(false)
    setMessage('')

    try {
      if (!navigator.locks) {
        setMessage('Браузер не поддерживает безопасную блокировку операции.')
        return
      }

      // Не допускаем одновременную отправку из двух вкладок.
      await navigator.locks.request(
        `cyberfocus-balance:${adminId}:${userId}`,
        { ifAvailable: true },
        async lock => {
          if (!lock) {
            setMessage('Операция уже выполняется в другой вкладке.')
            return
          }

          if (!await isCurrentAccount()) return

          const prepared = await preparePendingAdjustment(
            localStorage,
            {
              adminId,
              userId,
              amountKopecks: signedAmount,
              reason: reason.trim(),
            }
          )

          const marker = prepared.pending
          setPending(marker)

          const readStatus = () => supabase.rpc(
            'admin_get_balance_adjustment_status',
            { p_request_id: marker.requestId }
          )

          // Повторный запрос начинается с чтения статуса.
          if (prepared.existing) {
            const status = await readStatus()

            if (!status.error && await finish(status.data, marker)) return

            if (status.error || status.data?.success !== false) {
              setMessage('Результат пока не подтверждён.')
              return
            }
          }

          if (!await isCurrentAccount()) return

          const result = await supabase.rpc('admin_adjust_balance', {
            p_user_id: userId,
            p_amount_kopecks: signedAmount,
            p_reason: reason.trim(),
            p_request_id: marker.requestId,
          })

          if (!result.error && await finish(result.data, marker)) return

          const status = await readStatus()

          if (!status.error && await finish(status.data, marker)) return

          if (!await isCurrentAccount()) return

          const errorMessage = result.error?.message ?? ''
          const explicitRejection =
            Object.prototype.hasOwnProperty.call(errors, errorMessage) &&
            ['P0001', '42501'].includes(result.error?.code ?? '')

          // Удаляем отметку только при однозначном отказе новой операции.
          if (!prepared.existing && explicitRejection &&
              !status.error && status.data?.success === false) {
            forgetPendingAdjustment(localStorage, adminId, userId, marker)
            setPending(readPendingAdjustment(localStorage, adminId, userId))
            setMessage(errors[errorMessage])
            return
          }

          setMessage('Результат неизвестен. Запрос сохранён для проверки.')
        }
      )
    } catch (error) {
      if (mounted.current) {
        setMessage(
          error instanceof Error && error.message === 'PENDING_PAYLOAD_MISMATCH'
            ? 'Введи точно ту же сумму, тип операции и причину.'
            : 'Не удалось подтвердить операцию. Проверь сохранённый запрос.'
        )
      }
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <section style={{
      borderRadius: 14,
      padding: 16,
      marginBottom: 20,
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(139,92,246,0.25)',
    }}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: 'none',
          border: 0,
          color: '#e5e7eb',
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        <Wallet size={20} color="#a78bfa" />
        Управление балансом
        <ChevronDown size={20} style={{
          marginLeft: 'auto',
          transform: expanded ? 'rotate(180deg)' : 'none',
          transition: 'transform 0.2s',
        }} />
      </button>

      {expanded && (
        <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
          {pending && (
            <p style={{ color: '#fbbf24', fontSize: 13 }}>
              Есть неподтверждённая операция. Сайт проверяет её статус.
              Для повторной отправки введи исходные параметры.
            </p>
          )}

          <div className="mode-switch">
            <button type="button"
              disabled={busy}
              className={mode === 'credit' ? 'active' : ''}
              onClick={() => setMode('credit')}>
              Пополнить
            </button>
            <button type="button"
              disabled={busy}
              className={mode === 'debit' ? 'active' : ''}
              onClick={() => setMode('debit')}>
              Списать
            </button>
          </div>

          <label className="field-label">
            Сумма, ₽
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              placeholder="100.00"
              maxLength={8}
              disabled={busy}
              onChange={e => setAmount(e.target.value)}
            />
          </label>

          <label className="field-label">
            Причина операции
            <input
              type="text"
              value={reason}
              maxLength={300}
              disabled={busy}
              placeholder="Укажи причину"
              onChange={e => setReason(e.target.value)}
            />
          </label>

          <small style={{ color: '#9ca3af' }}>
            От 0,01 до 10 000 ₽. Причина будет видна клиенту.
            Не указывай пароли и конфиденциальные данные.
          </small>

          {message && (
            <p role="status" style={{
              color: success ? '#4ade80' : '#fbbf24',
              fontSize: 14,
            }}>
              {message}
            </p>
          )}

          <button
            type="button"
            className="btn btn-primary"
            disabled={
              busy || blocked || !ready || !validBalance ||
              kopecks === null || !validAdjustmentReason(reason)
            }
            onClick={() => void submit()}
          >
            {busy ? 'Проверяем операцию…' :
              pending ? 'Повторить запрос' :
              mode === 'credit' ? 'Пополнить баланс' : 'Списать средства'}
          </button>

          {pending && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void checkStatus()}
            >
              Проверить результат
            </button>
          )}
        </div>
      )}
    </section>
  )
}
