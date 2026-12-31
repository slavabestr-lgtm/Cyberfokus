import { AdminBalanceAdjustment } from './AdminBalanceAdjustment'

import { useEffect, useState } from 'react'
import { User, X, Wallet, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { rooms } from '../data/rooms'

interface UserDetails {
  user_id: string
  username: string | null
  role: string
  balance_kopecks: number | string | null
  bookings: {
    id: string
    room_id: string
    target: string
    booking_date: string
    booking_time: string
    hours: number
  }[]
  transactions: {
    id: string
    amount_kopecks: number | string
    operation_type: string
    description: string
    created_at: string
  }[]
}

const labels: Record<string, string> = {
  test_credit: 'Тестовое пополнение',
  deposit: 'Пополнение баланса',
  booking_payment: 'Оплата бронирования',
  refund: 'Возврат средств',
  admin_credit: 'Начисление администратором',
  admin_debit: 'Списание администратором',
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Yekaterinburg',
})

function formatMoney(value: number | string | null, signed = false) {
  if (value === null) return 'Нет кошелька'

  const amount = Number(value)
  if (!Number.isSafeInteger(amount)) return 'Недоступно'

  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    signDisplay: signed ? 'always' : 'auto',
  }).format(amount / 100)
}

export function AdminUserDetails({
  adminId,
  userId,
  onClose,
  onBalanceChanged,
}: {
  adminId: string
  userId: string
  onClose: () => void
  onBalanceChanged: () => void
}) {
  const [details, setDetails] = useState<UserDetails | null>(null)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [refreshing, setRefreshing] = useState(true)
  const [tab, setTab] = useState<'bookings' | 'transactions'>('bookings')

  // Получаем данные выбранного пользователя
  useEffect(() => {
    let active = true

    setRefreshing(true)
    setError(false)

    const loadDetails = async () => {
      try {
        const { data: auth } = await supabase.auth.getSession()

        if (!active || auth.session?.user.id !== adminId) return

        const { data, error } = await supabase.rpc(
          'admin_get_user_details',
          { p_user_id: userId }
        )

        if (error) throw error

        const result = data as UserDetails | null

        if (
          !result ||
          result.user_id !== userId ||
          !Array.isArray(result.bookings) ||
          !Array.isArray(result.transactions)
        ) {
          throw new Error('Invalid response')
        }

        if (active) setDetails(result)
      } catch {
        if (active) setError(true)
      } finally {
        if (active) setRefreshing(false)
      }
    }

    void loadDetails()

    return () => {
      active = false
    }
  }, [adminId, userId, revision])

  const current = details?.user_id === userId ? details : null

  return (
    <section style={{
      margin: 20,
      padding: 20,
      borderRadius: 16,
      background: 'rgba(139,92,246,0.07)',
      border: '1px solid rgba(139,92,246,0.3)',
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 16,
      }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <User size={21} color="#a78bfa" />
          {current?.username || 'Карточка пользователя'}
        </h3>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setRefreshing(true)
              setRevision(n => n + 1)
            }}
            aria-label="Обновить карточку"
          >
            <RefreshCw size={17} />
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={onClose}
            aria-label="Закрыть карточку"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {error ? (
        <p className="form-error">
          Не удалось загрузить данные пользователя.
        </p>
      ) : !current ? (
        <p>Загрузка данных...</p>
      ) : (
        <>
          <div style={{
            padding: 16,
            borderRadius: 12,
            background: 'rgba(255,255,255,0.04)',
            marginBottom: 20,
          }}>
            <small style={{ color: '#a78bfa' }}>
              {current.role === 'admin'
                ? 'Администратор'
                : 'Пользователь'}
            </small>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginTop: 8,
              fontSize: 24,
              fontWeight: 700,
            }}>
              <Wallet size={23} />
              {formatMoney(current.balance_kopecks)}
            </div>
          </div>

          {current.role === 'user' &&
            current.user_id !== adminId &&
            current.balance_kopecks != null && (
              <fieldset
                disabled={refreshing}
                aria-busy={refreshing}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                <AdminBalanceAdjustment
                  adminId={adminId}
                  userId={current.user_id}
                  username={current.username || 'Пользователь'}
                  balanceKopecks={refreshing ? null : current.balance_kopecks}
                  onAdjusted={() => {
                    setRefreshing(true)
                    setRevision(n => n + 1)
                    onBalanceChanged()
                  }}
                />
              </fieldset>
          )}

          <div className="mode-switch" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className={tab === 'bookings' ? 'active' : ''}
              aria-pressed={tab === 'bookings'}
              onClick={() => setTab('bookings')}
            >
              Бронирования
            </button>
            <button
              type="button"
              className={tab === 'transactions' ? 'active' : ''}
              aria-pressed={tab === 'transactions'}
              onClick={() => setTab('transactions')}
            >
              Операции
            </button>
          </div>

          <div style={{
            display: 'grid',
            gap: 10,
            maxHeight: 380,
            overflowY: 'auto',
          }}>
            {tab === 'bookings' ? (
              current.bookings.length === 0 ? (
                <p>Бронирований нет.</p>
              ) : current.bookings.map(b => (
                <div key={b.id} style={{
                  padding: 14,
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.04)',
                }}>
                  <strong>
                    {rooms.find(r => r.id === b.room_id)?.name || b.room_id}
                    {' — '}{b.target}
                  </strong>
                  <p style={{ color: '#9ca3af', fontSize: 13 }}>
                    {b.booking_date} · {b.booking_time} · {b.hours} ч.
                  </p>
                </div>
              ))
            ) : (
              current.transactions.length === 0 ? (
                <p>Финансовых операций нет.</p>
              ) : current.transactions.map(t => (
                <div key={t.id} style={{
                  padding: 14,
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.04)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}>
                  <div style={{ flex: '1 1 160px', overflowWrap: 'anywhere' }}>
                    <strong>
                      {labels[t.operation_type] || 'Финансовая операция'}
                    </strong>
                    <p style={{ color: '#9ca3af', fontSize: 12 }}>
                      {dateFormat.format(new Date(t.created_at))}
                    </p>
                    <p style={{ color: '#9ca3af', fontSize: 12 }}>
                      {t.description}
                    </p>
                  </div>

                  <strong style={{
                    color: Number(t.amount_kopecks) > 0
                      ? '#4ade80' : '#f87171',
                  }}>
                    {formatMoney(t.amount_kopecks, true)}
                  </strong>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </section>
  )
}
