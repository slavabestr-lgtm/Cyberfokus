import { AdminBalanceJournal } from './AdminBalanceJournal'

import { useEffect, useState } from 'react'
import { Users, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { AdminUserDetails } from './AdminUserDetails'

interface AdminUser {
  user_id: string
  username: string | null
  role: string
  balance_kopecks: number | string | null
  booking_count: number | string
}

const PAGE_SIZE = 25

const moneyFormat = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
})

function formatBalance(value: AdminUser['balance_kopecks']) {
  if (value === null) return 'Нет кошелька'

  const amount = Number(value)

  return Number.isSafeInteger(amount) && amount >= 0
    ? moneyFormat.format(amount / 100)
    : 'Недоступен'
}

export function AdminUsers({ adminId }: { adminId: string }) {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)

  const [result, setResult] = useState<{
    key: string
    rows: AdminUser[]
    hasNext: boolean
    error: string
  } | null>(null)

  const requestKey = JSON.stringify([
    adminId, search, page, revision
  ])

  // Запрашиваем данные через защищённую серверную функцию
  useEffect(() => {
    if (!adminId) return

    let active = true

    const loadUsers = async () => {
      try {
        const { data: auth } = await supabase.auth.getSession()

        if (!active || auth.session?.user.id !== adminId) return

        const { data, error } = await supabase.rpc(
          'admin_list_users',
          {
            p_search: search.trim(),
            p_limit: PAGE_SIZE + 1,
            p_offset: page * PAGE_SIZE,
          }
        )

        if (error) throw error
        if (!Array.isArray(data)) {
          throw new Error('Invalid response')
        }

        const rows = data as AdminUser[]

        if (active) {
          setResult({
            key: requestKey,
            rows: rows.slice(0, PAGE_SIZE),
            hasNext: rows.length > PAGE_SIZE,
            error: '',
          })
        }
      } catch {
        if (active) {
          setResult({
            key: requestKey,
            rows: [],
            hasNext: false,
            error: 'Не удалось получить список пользователей.',
          })
        }
      }
    }

    const timer = window.setTimeout(loadUsers, 250)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [adminId, search, page, revision, requestKey])

  const current = result?.key === requestKey ? result : null

  return (
    <>
    <section className="admin-table-wrap" style={{ marginBottom: 24 }}>
      <div className="table-heading">
        <div>
          <h3 style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}>
            <Users size={21} color="#a78bfa" />
            Пользователи
          </h3>
          <p>Профили, роли и личные балансы</p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setRevision(n => n + 1)}
          disabled={!current}
        >
          <RefreshCw size={16} /> Обновить
        </button>
      </div>

      <div style={{ padding: '0 20px 20px' }}>
        <label className="field-label">
          Поиск по никнейму
          <input
            type="search"
            maxLength={100}
            placeholder="Найти пользователя..."
            value={search}
            onChange={e => {
              setSearch(e.target.value)
              setSelectedId(null)
              setPage(0)
            }}
          />
        </label>
      </div>

      {!current ? (
        <div className="empty-state">
          Загрузка пользователей...
        </div>
      ) : current.error ? (
        <div className="empty-state">
          <p className="form-error">{current.error}</p>
        </div>
      ) : current.rows.length === 0 ? (
        <div className="empty-state">
          Пользователи не найдены.
        </div>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Пользователь</th>
                <th>Роль</th>
                <th>Баланс</th>
                <th>Бронирований</th>
              <th></th>
              </tr>
            </thead>
            <tbody>
              {current.rows.map(user => (
                <tr key={user.user_id}>
                  <td>
                    <b>{user.username || 'Без никнейма'}</b>
                  </td>
                  <td>
                    <span className="table-status">
                      {user.role === 'admin'
                        ? 'Администратор'
                        : 'Пользователь'}
                    </span>
                  </td>
                  <td>
                    <b>{formatBalance(user.balance_kopecks)}</b>
                  </td>
                  <td>{user.booking_count}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-primary"
                      aria-expanded={selectedId === user.user_id}
                      onClick={() => setSelectedId(current =>
                        current === user.user_id ? null : user.user_id
                      )}
                    >
                      Открыть
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedId && (
        <AdminUserDetails
          key={adminId + ':' + selectedId}
          adminId={adminId}
          userId={selectedId}
          onClose={() => setSelectedId(null)}
          onBalanceChanged={() => setRevision(n => n + 1)}
        />
      )}

      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 18,
      }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={page === 0 || !current}
          onClick={() => { setSelectedId(null); setPage(n => n - 1) }}
          aria-label="Предыдущая страница"
        >
          <ChevronLeft size={18} />
        </button>

        <span>Страница {page + 1}</span>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!current?.hasNext}
          onClick={() => { setSelectedId(null); setPage(n => n + 1) }}
          aria-label="Следующая страница"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </section>

    <AdminBalanceJournal
      key={adminId}
      adminId={adminId}
      revision={revision}
    />
    </>
  )
}
