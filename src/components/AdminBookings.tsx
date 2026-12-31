
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, RefreshCw, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { rooms } from '../data/rooms'

type BookingStatus = 'upcoming' | 'active' | 'completed' | 'cancelled'

interface AdminBooking {
  booking_id: string
  username: string | null
  room_id: string
  target: string
  mode: 'seat' | 'whole'
  booking_date: string
  booking_time: string
  hours: number
  status: BookingStatus
  paid_kopecks: string | null
  refund_kopecks: string | null
  refund_percent: number | null
  cancelled_at: string | null
  cancelled_by_role: string | null
  cancelled_by_username: string | null
}

interface BookingStats {
  total: number
  today: number
  upcoming: number
  active: number
  completed: number
  cancelled: number
}

interface BookingResponse {
  items: AdminBooking[]
  total: number
  page: number
  page_size: number
  stats: BookingStats
}

const PAGE_SIZE = 20

const statusLabels: Record<BookingStatus, string> = {
  upcoming: 'Предстоит',
  active: 'Активно',
  completed: 'Завершено',
  cancelled: 'Отменено',
}

// Форматируем копейки без потери точности
function formatMoney(value: string | null) {
  if (value === null || !/^\d+$/.test(value)) {
    return 'Неизвестно'
  }

  const digits = value.padStart(3, '0')
  const rubles = digits.slice(0, -2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

  return `${rubles},${digits.slice(-2)} ₽`
}

function formatDate(value: string) {
  return value.split('-').reverse().join('.')
}

function formatTimestamp(value: string | null) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleString('ru-RU', {
    timeZone: 'Asia/Yekaterinburg',
  })
}

export function AdminBookings({
  adminId,
  removeBooking,
}: {
  adminId: string
  removeBooking: (id: string) => Promise<boolean>
}) {
  const [search, setSearch] = useState('')
  const [room, setRoom] = useState('')
  const [status, setStatus] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const cancelLock = useRef(false)

  const [result, setResult] = useState<{
    key: string
    data: BookingResponse | null
    error: boolean
  } | null>(null)

  const invalidDates = Boolean(
    dateFrom && dateTo && dateFrom > dateTo
  )

  const requestKey = JSON.stringify([
    adminId, search, room, status,
    dateFrom, dateTo, page, revision,
  ])

  // Загружаем данные и обновляем статусы каждые 15 секунд
  useEffect(() => {
    if (!adminId || invalidDates) return

    let active = true
    let busy = false

    async function load() {
      if (!active || busy) return
      busy = true

      try {
        const { data: auth, error: authError } =
          await supabase.auth.getSession()

        if (!active) return

        if (authError || auth.session?.user.id !== adminId) {
          throw new Error('SESSION_CHANGED')
        }

        const { data, error } = await supabase.rpc(
          'admin_list_bookings',
          {
            p_search: search.trim() || null,
            p_room: room || null,
            p_status: status || null,
            p_date_from: dateFrom || null,
            p_date_to: dateTo || null,
            p_page: page,
          }
        )

        if (!active) return

        if (
          error ||
          !data ||
          !Array.isArray(data.items) ||
          !Number.isSafeInteger(data.total) ||
          data.total < 0 ||
          data.page !== page ||
          data.page_size !== PAGE_SIZE ||
          !data.stats
        ) {
          throw new Error('INVALID_RESPONSE')
        }

        const lastPage = Math.max(
          0, Math.ceil(data.total / PAGE_SIZE) - 1
        )

        if (page > lastPage) {
          setPage(lastPage)
          return
        }

        setResult({
          key: requestKey,
          data: data as BookingResponse,
          error: false,
        })
      } catch {
        if (active) {
          setResult({
            key: requestKey,
            data: null,
            error: true,
          })
        }
      } finally {
        busy = false
      }
    }

    const timer = window.setTimeout(load, 300)
    const interval = window.setInterval(load, 15000)

    window.addEventListener('focus', load)
    window.addEventListener('online', load)

    return () => {
      active = false
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('focus', load)
      window.removeEventListener('online', load)
    }
  }, [
    adminId, search, room, status,
    dateFrom, dateTo, page, revision,
    requestKey, invalidDates,
  ])

  const current = result?.key === requestKey
    ? result
    : null

  const data = current?.data
  const stats = data?.stats

  const cards = [
    { label: 'Всего бронирований', value: stats?.total },
    { label: 'На сегодня', value: stats?.today },
    { label: 'Предстоящие', value: stats?.upcoming },
    { label: 'Активные', value: stats?.active },
    { label: 'Завершённые', value: stats?.completed },
    { label: 'Отменённые', value: stats?.cancelled },
  ]

  function resetFilters() {
    setSearch('')
    setRoom('')
    setStatus('')
    setDateFrom('')
    setDateTo('')
    setPage(0)
  }

  // Используем существующую защищённую отмену
  async function handleCancel(booking: AdminBooking) {
    if (cancelLock.current) return

    if (
      booking.status !== 'upcoming' &&
      booking.status !== 'active'
    ) return

    const confirmed = window.confirm(
      `Отменить бронирование клиента ${booking.username || 'Без ника'}?\n\n` +
      `Место: ${booking.target}\n` +
      `Дата: ${formatDate(booking.booking_date)}, ${booking.booking_time}\n\n` +
      `На баланс клиента вернётся 100% оплаченной стоимости.`
    )

    if (!confirmed) return

    cancelLock.current = true
    setCancellingId(booking.booking_id)

    try {
      await removeBooking(booking.booking_id)
    } finally {
      cancelLock.current = false
      setCancellingId(null)
      setRevision(value => value + 1)
    }
  }

  return (
    <div className="admin-bookings">
      <div className="admin-stats admin-booking-stats">
        {cards.map(card => (
          <div className="admin-stat" key={card.label}>
            <span>{card.label}</span>
            <b>{card.value ?? '—'}</b>
            <small>Статистика клуба</small>
          </div>
        ))}
      </div>

      <section className="admin-table-wrap">
        <div className="table-heading">
          <div>
            <h3>Управление бронированиями</h3>
            <p>Все сессии и архив отмен · UTC+5</p>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setRevision(value => value + 1)}
          >
            <RefreshCw size={15}/>
            Обновить
          </button>
        </div>

        <div className="admin-booking-filters">
          <label className="field-label">
            Никнейм клиента
            <input
              value={search}
              maxLength={100}
              placeholder="Поиск по нику"
              onChange={event => {
                setSearch(event.target.value)
                setPage(0)
              }}
            />
          </label>

          <label className="field-label">
            Игровая зона
            <select
              value={room}
              onChange={event => {
                setRoom(event.target.value)
                setPage(0)
              }}
            >
              <option value="">Все зоны</option>
              {rooms.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field-label">
            Статус
            <select
              value={status}
              onChange={event => {
                setStatus(event.target.value)
                setPage(0)
              }}
            >
              <option value="">Все статусы</option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>

          <label className="field-label">
            Дата с
            <input
              type="date"
              value={dateFrom}
              onChange={event => {
                setDateFrom(event.target.value)
                setPage(0)
              }}
            />
          </label>

          <label className="field-label">
            Дата по
            <input
              type="date"
              value={dateTo}
              onChange={event => {
                setDateTo(event.target.value)
                setPage(0)
              }}
            />
          </label>

          <button
            type="button"
            className="btn journal-reset-button"
            onClick={resetFilters}
          >
            Сбросить фильтры
          </button>
        </div>

        {invalidDates ? (
          <div className="empty-state">
            <b>Некорректный диапазон дат</b>
            <p>Начальная дата должна быть не позже конечной.</p>
          </div>
        ) : current?.error ? (
          <div className="empty-state">
            <b>Не удалось загрузить бронирования</b>
            <button
              className="btn btn-ghost"
              onClick={() => setRevision(value => value + 1)}
            >
              Повторить
            </button>
          </div>
        ) : !data ? (
          <div className="empty-state">
            <p>Загрузка бронирований…</p>
          </div>
        ) : data.items.length === 0 ? (
          <div className="empty-state">
            <CalendarDays size={34}/>
            <b>Бронирования не найдены</b>
            <p>Попробуй изменить фильтры.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Клиент</th>
                  <th>Зона</th>
                  <th>Дата и время</th>
                  <th>Статус</th>
                  <th>Оплачено</th>
                  <th>Возврат</th>
                  <th>Действие</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map(booking => (
                  <tr key={booking.booking_id}>
                    <td>
                      <b>{booking.username || 'Без ника'}</b>
                    </td>
                    <td>
                      <b>
                        {rooms.find(item => item.id === booking.room_id)?.name
                          || booking.room_id}
                      </b>
                      <small>{booking.target}</small>
                      <small>
                        {booking.mode === 'whole'
                          ? 'Вся комната'
                          : 'Отдельное место'}
                      </small>
                    </td>
                    <td>
                      <b>{formatDate(booking.booking_date)}</b>
                      <small>
                        {booking.booking_time} · {booking.hours} ч.
                      </small>
                    </td>
                    <td>
                      <span className={`booking-status status-${booking.status}`}>
                        {statusLabels[booking.status]}
                      </span>
                    </td>
                    <td>
                      <b>{formatMoney(booking.paid_kopecks)}</b>
                    </td>
                    <td>
                      {booking.status === 'cancelled' ? (
                        <>
                          <b>
                            {formatMoney(booking.refund_kopecks)}
                            {' · '}{booking.refund_percent}%
                          </b>
                          <small>
                            {booking.cancelled_by_role === 'admin'
                              ? 'Администратор'
                              : 'Клиент'}
                            {': '}
                            {booking.cancelled_by_username || 'Без ника'}
                          </small>
                          <small>
                            {formatTimestamp(booking.cancelled_at)}
                          </small>
                        </>
                      ) : '—'}
                    </td>
                    <td>
                      {(
                        booking.status === 'upcoming' ||
                        booking.status === 'active'
                      ) ? (
                        <button
                          type="button"
                          className="delete-booking admin-booking-cancel"
                          disabled={cancellingId !== null}
                          onClick={() => void handleCancel(booking)}
                        >
                          <X size={14}/>
                          {cancellingId === booking.booking_id
                            ? 'Отменяем…'
                            : 'Отменить'}
                        </button>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && !invalidDates && (
          <div className="admin-booking-pagination">
            <span>Найдено: {data.total}</span>

            <button
              type="button"
              className="btn btn-ghost"
              disabled={page === 0}
              onClick={() => setPage(value => Math.max(0, value - 1))}
              aria-label="Предыдущая страница"
            >
              <ChevronLeft size={16}/>
            </button>

            <span>
              {page + 1} / {Math.max(1, Math.ceil(data.total / PAGE_SIZE))}
            </span>

            <button
              type="button"
              className="btn btn-ghost"
              disabled={(page + 1) * PAGE_SIZE >= data.total}
              onClick={() => setPage(value => value + 1)}
              aria-label="Следующая страница"
            >
              <ChevronRight size={16}/>
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
