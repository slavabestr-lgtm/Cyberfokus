
import { useEffect, useState } from 'react'
import { History, ArrowDownLeft, ArrowUpRight, ChevronDown } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface Transaction {
  id: string
  amount_kopecks: number
  operation_type: string
  description: string
  created_at: string
}

interface WalletHistoryProps {
  userId: string
  refresh?: number
}

const operationLabels: Record<string, string> = {
  test_credit: 'Тестовое пополнение',
  deposit: 'Пополнение баланса',
  booking_payment: 'Оплата бронирования',
  refund: 'Возврат средств',
  admin_credit: 'Начисление администратором',
  admin_debit: 'Списание администратором',
}

const moneyFormat = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  signDisplay: 'always',
})

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Yekaterinburg',
})

export function WalletHistory({
  userId,
  refresh = 0,
}: WalletHistoryProps) {
  const [history, setHistory] = useState<{
    userId: string
    rows: Transaction[]
    error: boolean
  } | null>(null)

  // Загружаем только операции текущего пользователя
  useEffect(() => {
    let active = true
    let busy = false

    const loadHistory = async () => {
      if (!active || busy) return
      busy = true

      try {
        const { data, error } = await supabase
          .from('wallet_transactions')
          .select('id, amount_kopecks, operation_type, description, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(20)

        if (error) throw error

        const rows = (data ?? []).map(row => ({
          ...row,
          amount_kopecks: Number(row.amount_kopecks),
        }))

        if (rows.some(row =>
          !Number.isSafeInteger(row.amount_kopecks)
        )) {
          throw new Error('Некорректная сумма операции')
        }

        if (active) {
          setHistory({ userId, rows, error: false })
        }
      } catch {
        if (active) {
          setHistory({ userId, rows: [], error: true })
        }
      } finally {
        busy = false
      }
    }

    void loadHistory()

    const timer = window.setInterval(loadHistory, 10000)

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [userId, refresh])

  // Не показываем историю предыдущего аккаунта
  const current = history?.userId === userId ? history : null

  return (
    <details style={{
      borderRadius: 22,
      padding: 24,
      marginBottom: 24,
      background: 'rgba(17, 19, 31, 0.92)',
      border: '1px solid rgba(255,255,255,0.1)',
    }}>
      <style>{`
        .wallet-history-chevron {
          transition: transform 0.2s ease;
        }
        details[open] > summary .wallet-history-chevron {
          transform: rotate(180deg);
        }
      `}</style>
      <summary style={{
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontSize: 19,
        fontWeight: 700,
        marginBottom: 8,
      }}>
        <History size={21} color="#a78bfa" />
        История операций
      <ChevronDown className="wallet-history-chevron" size={20} style={{ marginLeft: "auto", color: "#a78bfa" }} />
      </summary>

      <p style={{
        color: '#9ca3af',
        fontSize: 13,
        marginBottom: 18,
      }}>
        Последние 20 операций · Время клуба UTC+5
      </p>

      {!current ? (
        <p>Загрузка истории...</p>
      ) : current.error ? (
        <p className="form-error">
          Не удалось загрузить историю.
          Повторная попытка через несколько секунд.
        </p>
      ) : current.rows.length === 0 ? (
        <p style={{ color: '#9ca3af' }}>
          Финансовых операций пока нет.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {current.rows.map(item => {
            const positive = item.amount_kopecks > 0
            const color = positive ? '#4ade80' : '#f87171'
            const Icon = positive ? ArrowDownLeft : ArrowUpRight

            return (
              <div key={item.id} style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                padding: 14,
                borderRadius: 14,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}>
                <div style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 40,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: 12,
                  background: positive
                    ? 'rgba(74,222,128,0.1)'
                    : 'rgba(248,113,113,0.1)',
                  color,
                }}>
                  <Icon size={20} />
                </div>

                <div style={{
                  flex: '1 1 160px',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}>
                  <strong style={{ display: 'block' }}>
                    {operationLabels[item.operation_type]
                      ?? 'Финансовая операция'}
                  </strong>

                  <div style={{
                    color: '#9ca3af',
                    fontSize: 12,
                    marginTop: 4,
                  }}>
                    {dateFormat.format(new Date(item.created_at))}
                  </div>

                  {item.description && (
                    <div style={{
                      color: '#9ca3af',
                      fontSize: 12,
                      marginTop: 4,
                    }}>
                      {item.description}
                    </div>
                  )}
                </div>

                <strong style={{
                  color,
                  fontSize: 16,
                  whiteSpace: 'nowrap',
                }}>
                  {moneyFormat.format(item.amount_kopecks / 100)}
                </strong>
              </div>
            )
          })}
        </div>
      )}
    </details>
  )
}
