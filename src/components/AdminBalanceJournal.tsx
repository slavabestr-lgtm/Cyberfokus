import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  History,
} from 'lucide-react'
import { supabase } from '../lib/supabase'

interface JournalEntry {
  request_id: string
  actor_id: string
  actor_username: string | null
  user_id: string
  client_username: string | null
  amount_kopecks: number
  balance_before: string
  balance_after: string
  reason: string
  operation_type: 'admin_credit' | 'admin_debit'
  created_at: string
}

interface JournalResponse {
  items: JournalEntry[]
  total: number
  page: number
  page_size: number
}

const PAGE_SIZE = 20

// Форматирование суммы без потери точности
function formatMoney(value: string | number) {
  const raw = String(value)

  if (!/^-?\d+$/.test(raw)) return 'Недоступно'

  const negative = raw.startsWith('-')
  const digits = raw.replace('-', '').padStart(3, '0')
  const rubles = digits.slice(0, -2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

  return `${negative ? '−' : ''}${rubles},${digits.slice(-2)} ₽`
}

// Время клуба
function formatDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleString('ru-RU', {
    timeZone: 'Asia/Yekaterinburg',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const inputStyle = {
  width: '100%',
  minWidth: 0,
  padding: '12px 14px',
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,0.12)',
  background: '#141422',
  color: '#fff',
  fontSize: 14,
  boxSizing: 'border-box' as const,
}

export function AdminBalanceJournal({
  adminId,
  revision = 0,
}: {
  adminId: string
  revision?: number
}) {
  const [expanded, setExpanded] = useState(false)
  const [client, setClient] = useState('')
  const [admin, setAdmin] = useState('')
  const [operation, setOperation] = useState('')
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)

  const [result, setResult] = useState<{
    key: string
    data: JournalResponse | null
    error: boolean
  } | null>(null)

  const requestKey = JSON.stringify([
    adminId, client, admin, operation,
    page, refresh, revision,
  ])

  // Загружаем журнал только в развёрнутом состоянии
  useEffect(() => {
    if (!expanded || !adminId) return

    let active = true

    const loadJournal = async () => {
      try {
        const { data: auth } = await supabase.auth.getSession()

        if (!active) return

        if (auth.session?.user.id !== adminId) {
          throw new Error('ACCOUNT_CHANGED')
        }

        const { data, error } = await supabase.rpc(
          'admin_list_balance_adjustments',
          {
            p_client: client.trim() || null,
            p_admin: admin.trim() || null,
            p_operation_type: operation || null,
            p_page: page,
          }
        )

        if (error) throw error

        const response = data as JournalResponse | null

        if (
          !response ||
          !Array.isArray(response.items) ||
          response.items.length > PAGE_SIZE ||
          !Number.isSafeInteger(response.total) ||
          response.total < 0 ||
          response.page !== page ||
          response.page_size !== PAGE_SIZE
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        if (active) {
          setResult({
            key: requestKey,
            data: response,
            error: false,
          })
        }
      } catch {
        if (active) {
          setResult({
            key: requestKey,
            data: null,
            error: true,
          })
        }
      }
    }

    // Не отправляем запрос на каждую введённую букву
    const timer = window.setTimeout(loadJournal, 300)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [
    expanded, adminId, client, admin,
    operation, page, requestKey,
  ])

  const current = result?.key === requestKey ? result : null
  const journal = current?.data
  const pages = Math.max(
    1,
    Math.ceil((journal?.total ?? 0) / PAGE_SIZE)
  )

  const resetFilters = () => {
    setClient('')
    setAdmin('')
    setOperation('')
    setPage(0)
  }

  return (
    <section
      className="admin-table-wrap"
      style={{ marginBottom: 24 }}
    >
      <div className="table-heading">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            if (!expanded) setRefresh(n => n + 1)
            setExpanded(!expanded)
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            width: '100%',
            border: 'none',
            background: 'none',
            color: 'white',
            cursor: 'pointer',
            padding: 0,
            textAlign: 'left',
          }}
        >
          <span style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 19,
            fontWeight: 700,
          }}>
            <History size={22} color="#a78bfa" />
            Финансовый журнал
          </span>

          <ChevronDown
            size={22}
            style={{
              transform: expanded
                ? 'rotate(180deg)'
                : 'rotate(0deg)',
              transition: 'transform 0.2s',
            }}
          />
        </button>
      </div>

      {expanded && (
        <>
          <div style={{ padding: '0 20px 20px' }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
              gap: 12,
            }}>
              <input
                style={inputStyle}
                placeholder="Ник клиента"
                aria-label="Поиск по клиенту"
                maxLength={100}
                value={client}
                onChange={event => {
                  setClient(event.target.value)
                  setPage(0)
                }}
              />

              <input
                style={inputStyle}
                placeholder="Ник администратора"
                aria-label="Поиск по администратору"
                maxLength={100}
                value={admin}
                onChange={event => {
                  setAdmin(event.target.value)
                  setPage(0)
                }}
              />

              <select
                style={inputStyle}
                aria-label="Тип операции"
                value={operation}
                onChange={event => {
                  setOperation(event.target.value)
                  setPage(0)
                }}
              >
                <option value="">Все операции</option>
                <option value="admin_credit">Начисления</option>
                <option value="admin_debit">Списания</option>
              </select>
            </div>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              marginTop: 16,
            }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setRefresh(n => n + 1)}
                disabled={!current}
              >
                <RefreshCw size={16} />
                Обновить
              </button>

              <button
                type="button"
                className="btn journal-reset-button"
                onClick={resetFilters}
              >
                Сбросить фильтры
              </button>

              {journal && (
                <span style={{
                  marginLeft: 'auto',
                  color: '#a1a1b5',
                  fontSize: 14,
                }}>
                  Операций: {journal.total}
                </span>
              )}
            </div>
          </div>

          {!current ? (
            <div className="empty-state" role="status">
              Загрузка журнала…
            </div>
          ) : current.error ? (
            <div className="empty-state" role="alert">
              Не удалось загрузить финансовый журнал.
            </div>
          ) : !journal?.items.length ? (
            <div className="empty-state">
              Операций не найдено.
            </div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Дата и время</th>
                    <th>Администратор</th>
                    <th>Клиент</th>
                    <th>Операция</th>
                    <th>Баланс до</th>
                    <th>Баланс после</th>
                    <th>Причина</th>
                  </tr>
                </thead>

                <tbody>
                  {journal.items.map(item => {
                    const credit =
                      item.operation_type === 'admin_credit'

                    return (
                      <tr key={item.request_id}>
                        <td>{formatDate(item.created_at)}</td>

                        <td title={item.actor_id}>
                          <b>
                            {item.actor_username || 'Без имени'}
                          </b>
                        </td>

                        <td title={item.user_id}>
                          <b>
                            {item.client_username || 'Без имени'}
                          </b>
                        </td>

                        <td>
                          <b style={{
                            color: credit ? '#4ade80' : '#f87171',
                            whiteSpace: 'nowrap',
                          }}>
                            {credit ? '+' : ''}
                            {formatMoney(item.amount_kopecks)}
                          </b>

                          <small>
                            {credit ? 'Начисление' : 'Списание'}
                          </small>
                        </td>

                        <td style={{ whiteSpace: 'nowrap' }}>
                          {formatMoney(item.balance_before)}
                        </td>

                        <td style={{ whiteSpace: 'nowrap' }}>
                          {formatMoney(item.balance_after)}
                        </td>

                        <td style={{
                          minWidth: 180,
                          maxWidth: 320,
                          whiteSpace: 'normal',
                          overflowWrap: 'anywhere',
                        }}>
                          {item.reason}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {journal && (pages > 1 || page > 0) && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: 16,
              padding: 20,
            }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={page === 0}
                onClick={() => setPage(n => n - 1)}
                aria-label="Предыдущая страница"
              >
                <ChevronLeft size={18} />
                Назад
              </button>

              <span>
                {page + 1} из {pages}
              </span>

              <button
                type="button"
                className="btn btn-primary"
                disabled={page + 1 >= pages}
                onClick={() => setPage(n => n + 1)}
                aria-label="Следующая страница"
              >
                Далее
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}