import { createPortal } from 'react-dom'
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CircleX, AlertTriangle } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { ArrowDown, ArrowRight, CalendarDays, Check, ChevronDown, Clock3, Gamepad2, Headphones, Heart, Menu, Monitor, ShieldCheck, Sparkles, User, Users, X, Zap } from 'lucide-react'
import { rooms, seatNames, type Room } from './data/rooms'
import { supabase } from './lib/supabase'
import {
  loadAvailability,
  getSeatAvailability,
  type AvailabilityBooking
} from './lib/availability'
import { DONATE_LABEL, DONATE_URL } from './lib/donate'
import './styles/adminBookings.css'
import { PartyPlanner } from './components/PartyPlanner'
import { GamesCatalog } from './components/GamesCatalog'
import { forgetCancellation, pendingCancellationIds, recoverCancellation, submitCancellation, type Refund } from './lib/cancellationRecovery'

const ProfilePage = lazy(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })))
const AuthModal = lazy(() => import('./components/AuthModal').then(m => ({ default: m.AuthModal })))
const AdminUsers = lazy(() => import('./components/AdminUsers').then(m => ({ default: m.AdminUsers })))
const AdminBookings = lazy(() => import('./components/AdminBookings').then(m => ({ default: m.AdminBookings })))

export type Booking = { id: string; userId?: string | null; name: string; phone: string; roomId: string; target: string; mode: 'seat' | 'whole'; date: string; time: string; hours: number; created: string }
type PageId = 'home' | 'booking' | 'admin' | 'profile'

type BookingRow = {
  id: string
  user_id: string | null
  name: string
  phone: string
  room_id: string
  target: string
  mode: 'seat' | 'whole'
  booking_date: string
  booking_time: string
  hours: number
  created_at: string
}

const mapRowToBooking = (row: BookingRow): Booking => ({
  id: row.id,
  userId: row.user_id,
  name: row.name,
  phone: row.phone,
  roomId: row.room_id,
  target: row.target,
  mode: row.mode,
  date: row.booking_date,
  time: row.booking_time,
  hours: row.hours,
  created: new Date(row.created_at).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }),
})

function App() {
  const [page, setPage] = useState<PageId>('home')
  const [selectedRoom, setSelectedRoom] = useState('hall')
  const [authOpen, setAuthOpen] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profileName, setProfileName] = useState('')
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [bookings, setBookings] = useState<Booking[]>([])
  const [cancellationBalanceRefresh, setCancellationBalanceRefresh] = useState(0)
  const cancellationsInFlight = useRef(new Set<string>())
  const [mobileMenu, setMobileMenu] = useState(false)
  const [toast, setToast] = useState('')
  const [toastType, setToastType] = useState<'success' | 'error' | 'warning'>('success')

  const notify = (
    message: string,
    type: 'success' | 'error' | 'warning' = 'success'
  ) => {
    setToastType(type)
    setToast(message)
  }

  const isAdmin = Boolean(session && role === 'admin')

  const loadBookingsFromDb = useCallback(async (currentSession: Session | null) => {
    if (!currentSession?.user) {
      setBookings([])
      return
    }
    const { data, error } = await supabase
      .from('bookings')
      .select('id, user_id, name, phone, room_id, target, mode, booking_date, booking_time, hours, created_at')
      .order('created_at', { ascending: false })
    if (!error && data) {
      setBookings((data as BookingRow[]).map(mapRowToBooking))
    }
  }, [])

  const loadProfileMeta = useCallback((userId?: string) => {
    if (!userId) {
      setProfileName('')
      setRole('user')
      return
    }
    supabase
      .from('profiles')
      .select('username, role')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        setProfileName(data?.username ?? '')
        setRole(data?.role === 'admin' ? 'admin' : 'user')
      })
  }, [])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      const current = data.session ?? null
      setSession(current)
      loadProfileMeta(current?.user?.id)
      void loadBookingsFromDb(current)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      loadProfileMeta(nextSession?.user?.id)
      void loadBookingsFromDb(nextSession)
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [loadProfileMeta, loadBookingsFromDb])

  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 5000); return () => window.clearTimeout(timer) }, [toast])
  useEffect(() => {
    if (page === 'admin' && !isAdmin) {
      setPage('home')
    }
  }, [page, isAdmin])

  // Восстановление незавершённых платежей
  const recoveryUserId = session?.user.id

  const checkCancellation = async (id: string, userId: string) => {
    const { data } = await supabase.auth.getSession()
    if (data.session?.user.id !== userId) throw new Error('ACCOUNT_CHANGED')
    return supabase.rpc('get_booking_cancellation_status', { p_booking_id: id })
  }

  const finishCancellation = useCallback(async (refund: Refund, userId: string, restored: boolean) => {
    const { data } = await supabase.auth.getSession()
    if (data.session?.user.id !== userId) return false
    forgetCancellation(localStorage, userId, refund.booking_id)
    setBookings(current => current.filter(item => item.id !== refund.booking_id))
    setCancellationBalanceRefresh(current => current + 1)
    setToastType('success')
    setToast((restored ? 'Результат отмены восстановлен. ' : 'Бронирование отменено. ') +
      'Возврат на баланс владельца: ' + (refund.refund_kopecks / 100).toLocaleString('ru-RU') + ' ₽')
    return true
  }, [])

  useEffect(() => {
    if (!recoveryUserId) return
    let active = true
    let running = false
    const recoverPendingCancellations = async () => {
      if (!active || running || !navigator.onLine) return
      running = true
      try {
        const ids = pendingCancellationIds(localStorage, recoveryUserId)
        for (const id of ids) {
          if (!active) return
          const lock = recoveryUserId + ':' + id
          if (cancellationsInFlight.current.has(lock)) continue
          cancellationsInFlight.current.add(lock)
          try {
            const refund = await recoverCancellation(id, () => checkCancellation(id, recoveryUserId))
            if (active && refund) await finishCancellation(refund, recoveryUserId, true)
          } finally { cancellationsInFlight.current.delete(lock) }
        }
      } catch { /* При сбое сохраняем отметки для следующей проверки. */ }
      finally { running = false }
    }
    const recover = () => { void recoverPendingCancellations() }
    recover()
    window.addEventListener('online', recover)
    window.addEventListener('focus', recover)
    const timer = window.setInterval(recover, 15000)
    return () => {
      active = false
      window.removeEventListener('online', recover)
      window.removeEventListener('focus', recover)
      window.clearInterval(timer)
    }
  }, [recoveryUserId, finishCancellation])

  useEffect(() => {
    if (!recoveryUserId) return

    let active = true
    let running = false

    const recoverPending = async () => {
      if (!active || running || !navigator.onLine) return

      running = true

      try {
        const prefix = 'cyberfocus:booking:v1:'
        const pending: { key: string; id: string }[] = []

        // Ищем запросы только текущего аккаунта
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)

          if (!key?.startsWith(prefix)) continue

          try {
            const params = JSON.parse(key.slice(prefix.length))
            if (!Array.isArray(params)) continue
            if (params[0] !== recoveryUserId) continue

            const id = localStorage.getItem(key)
            if (id) pending.push({ key, id })
          } catch {
            // Пропускаем повреждённые записи
          }
        }

        let recovered = 0
        let missing = 0

        for (const request of pending) {
          if (!active) return

          const { data, error } = await supabase
            .rpc('get_booking_request_status', {
              p_request_id: request.id
            })
            .single()

          if (!active) return
          if (error) continue

          const result = data as {
            status?: string
            booking_id?: string | null
          } | null

          if (result?.status === 'confirmed') {
            const { data: row, error: rowError } = await supabase
              .from('bookings')
              .select('id, user_id, name, phone, room_id, target, mode, booking_date, booking_time, hours, created_at')
              .eq('id', result.booking_id)
              .eq('user_id', recoveryUserId)
              .single()

            if (!active) return
            if (rowError || !row) continue

            const booking = mapRowToBooking(row as BookingRow)

            setBookings(current => [
              booking,
              ...current.filter(item => item.id !== booking.id)
            ])

            recovered++
          } else if (result?.status === 'processed_missing') {
            missing++
          } else {
            // Неизвестный результат сохраняем
            continue
          }

          if (localStorage.getItem(request.key) === request.id) {
            localStorage.removeItem(request.key)
          }
        }

        if (!active) return

        if (recovered || missing) {
          setToastType(missing ? 'warning' : 'success')
          setToast(
            'Восстановлено бронирований: ' + recovered +
            (missing ? '. Обработано без активной брони: ' + missing : '')
          )
        }
      } catch {
        // При сбое запросы остаются для следующей проверки
      } finally {
        running = false
      }
    }

    void recoverPending()

    const onOnline = () => { void recoverPending() }

    window.addEventListener('online', onOnline)

    return () => {
      active = false
      window.removeEventListener('online', onOnline)
    }
  }, [recoveryUserId])

  const openBooking = (roomId = 'hall') => { setSelectedRoom(roomId); setPage('booking'); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  const saveBooking = async (booking: Booking) => {
    if (!session?.user) {
      notify('Для бронирования войди в аккаунт или зарегистрируйся.', 'warning')
      setAuthOpen(true)
      return
    }

    // Уникальный ключ для аккаунта и параметров брони
    const requestKey = 'cyberfocus:booking:v1:' + JSON.stringify([
      session.user.id,
      booking.roomId,
      booking.target,
      booking.mode,
      booking.date,
      booking.time,
      booking.hours
    ])

    let requestId: string

    try {
      requestId = localStorage.getItem(requestKey)
        || crypto.randomUUID()

      localStorage.setItem(requestKey, requestId)
    } catch {
      notify('Не удалось сохранить платёжный запрос. Оплата не выполнена.', 'error')
      return
    }

    const userId = session.user.id

    const forgetRequest = () => {
      try {
        if (localStorage.getItem(requestKey) === requestId) {
          localStorage.removeItem(requestKey)
        }
      } catch {
        // Сервер уже подтвердил результат
      }
    }

    const finishBooking = async (row: BookingRow) => {
      const { data: authData } = await supabase.auth.getSession()
      if (authData.session?.user.id !== userId) return

      const savedBooking = mapRowToBooking(row)

      setBookings(current => [
        savedBooking,
        ...current.filter(item => item.id !== savedBooking.id)
      ])

      forgetRequest()
      setPage('profile')
      notify('Бронирование успешно оплачено!')
    }

    // Проверяем результат без повторного списания
    const recoverBooking = async () => {
      try {
        const { data: rawStatus, error: statusError } = await supabase
          .rpc('get_booking_request_status', {
            p_request_id: requestId
          })
          .single()

        if (statusError) throw statusError

        const status = rawStatus as {
          status?: string
          booking_id?: string | null
        } | null

        if (status?.status === 'confirmed' && typeof status.booking_id === 'string') {
          const { data: row, error: rowError } = await supabase
            .from('bookings')
            .select('id, user_id, name, phone, room_id, target, mode, booking_date, booking_time, hours, created_at')
            .eq('id', status.booking_id)
            .eq('user_id', userId)
            .single()

          if (rowError || !row) {
            throw new Error('Бронь пока недоступна')
          }

          await finishBooking(row as BookingRow)
          return
        }

        if (status?.status === 'processed_missing') {
          forgetRequest()
          notify('Запрос обработан, но бронь больше не существует.', 'warning')
          return
        }
      } catch {
        // Сохраняем идентификатор до выяснения результата
      }

      notify('Результат оплаты пока неизвестен. Запрос сохранён.', 'warning')
    }

    try {
      // Оплата и создание брони выполняются на сервере
      const { data, error } = await supabase
        .rpc('create_paid_booking', {
          p_phone: booking.phone,
          p_room_id: booking.roomId,
          p_target: booking.target,
          p_mode: booking.mode,
          p_date: booking.date,
          p_time: booking.time,
          p_hours: booking.hours,
          p_request_id: requestId,
        })

      if (error) {
        console.error('Paid booking error:', error)

        if (error.message.includes('REQUEST_PAYLOAD_MISMATCH')) {
          notify('Параметры запроса изменились. Проверь историю бронирований.', 'warning')
        } else if (error.message.includes('BOOKING_ALREADY_PROCESSED')) {
          await recoverBooking()
        } else if (error.message.includes('BOOKING_IN_PAST')) {
          notify('Выбранное время уже прошло. Выбери другое время.', 'warning')
        } else if (error.message.includes('INSUFFICIENT_FUNDS')) {
          notify('Недостаточно средств на балансе.', 'warning')
        } else if (error.code === '23P01') {
          notify('Выбранное место уже занято. Деньги не списаны.', 'warning')
        } else if (error.message.includes('INVALID_PHONE')) {
          notify('Укажи корректный номер телефона.', 'warning')
        } else if (error.message.includes('AUTH_REQUIRED')) {
          notify('Необходимо войти в аккаунт.', 'warning')
          setAuthOpen(true)
        } else if (error.code === '42501') {
          notify('Недостаточно прав для бронирования.', 'error')
        } else {
          await recoverBooking()
        }
        return
      }

      if (!data) {
        await recoverBooking()
        return
      }

      await finishBooking(data as BookingRow)
    } catch {
      await recoverBooking()
    }
  }

  // Отмена с возвратом: сохраняем отметку ДО отправки запроса.
  const removeBooking = async (id: string): Promise<boolean> => {
    if (!session?.user) {
      notify('Необходимо войти в аккаунт.', 'warning')
      return false
    }
    const userId = session.user.id
    const lock = userId + ':' + id
    if (cancellationsInFlight.current.has(lock)) {
      notify('Результат отмены уже проверяется.', 'warning')
      return false
    }
    cancellationsInFlight.current.add(lock)
    try {
      const outcome = await submitCancellation({
        storage: localStorage,
        userId,
        bookingId: id,
        cancel: async () => {
          const { data } = await supabase.auth.getSession()
          if (data.session?.user.id !== userId) throw new Error('ACCOUNT_CHANGED')
          return supabase.rpc('cancel_paid_booking', { p_booking_id: id })
        },
        status: () => checkCancellation(id, userId),
      })
      if (outcome.kind === 'confirmed') return await finishCancellation(outcome.refund, userId, false)
      const { data } = await supabase.auth.getSession()
      if (data.session?.user.id !== userId) return false
      if (outcome.kind === 'storage_failed') {
        notify('Не удалось сохранить запрос. Отмена не отправлена.', 'error')
      } else if (outcome.kind === 'rejected') {
        if (outcome.message === 'BOOKING_ALREADY_COMPLETED') {
          notify('Бронирование уже завершено. Отмена и возврат средств недоступны.', 'warning')
        } else if (outcome.message === 'CANCELLATION_TOO_LATE') {
          notify('До начала менее часа. Отмена недоступна.', 'warning')
        } else {
          notify('Сервер отклонил отмену. Возврат не выполнен.', 'error')
        }
      } else {
        notify('Ответ об отмене не подтверждён. Проверим автоматически при восстановлении связи.', 'warning')
      }
      return false
    } catch {
      const { data } = await supabase.auth.getSession()
      if (data.session?.user.id === userId) notify('Не удалось подтвердить отмену. Проверь историю и баланс.', 'warning')
      return false
    } finally { cancellationsInFlight.current.delete(lock) }
  }

  const navigate = (next: PageId) => {
    if (next === 'admin' && !isAdmin) {
      notify('Доступ к панели только у администратора', 'warning')
      return
    }
    setPage(next)
    setMobileMenu(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleAccountClick = () => {
    setMobileMenu(false)
    if (session) {
      navigate('profile')
    } else {
      setAuthOpen(true)
    }
  }

  return <div className="app-shell">
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <Header page={page} navigate={navigate} mobileMenu={mobileMenu} setMobileMenu={setMobileMenu} session={session} profileName={profileName} isAdmin={isAdmin} onAccountClick={handleAccountClick}/>
    <ChunkErrorBoundary>
    <Suspense fallback={<div role="status" style={{padding: 40, textAlign: 'center', color: '#94a3b8'}}>
        {'Загрузка...'}
      </div>}>
    {page === 'home' ? <Home navigate={navigate} openBooking={openBooking} bookingsCount={bookings.length}/> : page === 'booking' ? <BookingPage rooms={rooms} bookings={bookings} selectedRoom={selectedRoom} setSelectedRoom={setSelectedRoom} onSubmit={saveBooking} profileName={profileName} isAuthenticated={Boolean(session?.user)} onOpenAuth={() => setAuthOpen(true)} onBack={() => navigate('home')}/> : page === 'profile' ? <ProfilePage cancellationBalanceRefresh={cancellationBalanceRefresh} onCancelBooking={removeBooking} isAdmin={isAdmin} session={session} bookings={bookings} onBack={() => navigate('home')} onOpenAuth={() => setAuthOpen(true)} onOpenBooking={() => openBooking('hall')} onToast={msg => notify(msg, /ошибк|не удалось|неверн|error|invalid/i.test(msg) ? 'error' : 'success')} onProfileSaved={() => loadProfileMeta(session?.user?.id)}/> : isAdmin ? <AdminPage adminId={session?.user.id ?? ''} bookings={bookings} removeBooking={removeBooking} onBack={() => navigate('home')}/> : <Home navigate={navigate} openBooking={openBooking} bookingsCount={bookings.length}/>}
    </Suspense>
    </ChunkErrorBoundary>
    <div className="container" style={{ paddingBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, padding: "18px 22px", borderRadius: 18, background: "linear-gradient(135deg, rgba(139,92,246,0.14), rgba(236,72,153,0.08))", border: "1px solid rgba(139,92,246,0.28)" }}>
        <div>
          <strong style={{ display: "block", fontSize: 16, marginBottom: 4 }}>Понравился проект CyberФокус?</strong>
          <span style={{ color: "#cbd5e1", fontSize: 14 }}>Сайт создан для портфолио — можно поддержать автора на развитие новых проектов.</span>
        </div>
        <a href={DONATE_URL} target="_blank" rel="noopener noreferrer" className="btn btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: 8, textDecoration: "none" }}>
          <Heart size={16} /> {DONATE_LABEL}
        </a>
      </div>
    </div>
    <Footer navigate={navigate}/>
    <ChunkErrorBoundary>
    <Suspense fallback={<div role="status" style={{padding: 40, textAlign: 'center', color: '#94a3b8'}}>
        {'Загрузка...'}
      </div>}>
    {authOpen && <AuthModal session={session} onClose={() => setAuthOpen(false)} onToast={msg => notify(msg, /ошибк|не удалось|неверн|error|invalid/i.test(msg) ? 'error' : 'success')}/>}
    </Suspense>
    </ChunkErrorBoundary>
    {toast && createPortal(
    <div
      className={`toast toast-${toastType}`}
      role={toastType === 'success' ? 'status' : 'alert'}
    >
      {toastType === 'error'
        ? <CircleX size={19}/>
        : toastType === 'warning'
          ? <AlertTriangle size={19}/>
          : <Check size={19}/>}
      <span>{toast}</span>
    </div>,
    document.body
  )}
  </div>
}

function Header({ page, navigate, mobileMenu, setMobileMenu, session, profileName, isAdmin, onAccountClick }: { page: PageId; navigate: (p: PageId) => void; mobileMenu: boolean; setMobileMenu: (v: boolean) => void; session: Session | null; profileName: string; isAdmin: boolean; onAccountClick: () => void }) {
  const authLabel = session ? (profileName.trim() || session.user.email?.split('@')[0] || 'Профиль') : 'Войти'
  return <header className="site-header"><div className="container nav-wrap">
    <button className="brand" onClick={() => navigate('home')} aria-label="На главную"><span className="brand-mark"><Zap size={21} fill="currentColor"/></span><span className="brand-name">cyber<span>фокус</span></span></button>
    <nav className={mobileMenu ? 'nav-links nav-open' : 'nav-links'}><button className={page === 'home' ? 'nav-active' : ''} onClick={() => navigate('home')}>Главная</button><a href={page === 'home' ? '#zones' : undefined} onClick={() => { if(page !== 'home') navigate('home') }}>Игровые зоны</a><a href={page === 'home' ? '#about' : undefined} onClick={() => { if(page !== 'home') navigate('home') }}>О клубе</a>{isAdmin && <button className={page === 'admin' ? 'nav-active' : ''} onClick={() => navigate('admin')}>Админ-панель</button>}{session && <button className={page === 'profile' ? 'nav-active' : ''} onClick={() => navigate('profile')}>Профиль</button>}</nav>
    <button type="button" onClick={onAccountClick} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, background: page === 'profile' ? "rgba(139,92,246,0.22)" : "rgba(255,255,255,0.08)", color: "#f4f6fb", border: page === 'profile' ? "1px solid rgba(139,92,246,0.55)" : "1px solid rgba(255,255,255,0.18)", fontWeight: 600, whiteSpace: "nowrap", cursor: "pointer" }}><User size={16} color="#f4f6fb"/><span>{authLabel}</span></button>
    <button className="nav-cta" onClick={() => navigate('booking')}>Забронировать <ArrowRight size={16}/></button>
    <button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Меню">{mobileMenu ? <X/> : <Menu/>}</button>
  </div></header>
}

function Home({ navigate, openBooking, bookingsCount }: { navigate: (p: 'home'|'booking'|'admin') => void; openBooking: (id?: string) => void; bookingsCount: number }) {
  return <main>
    <section className="hero container">
      <div className="hero-copy"><div className="eyebrow"><span className="live-dot"/> GAMING CLUB <span className="eyebrow-line"/> LEVEL UP YOUR GAME</div>
        <h1>ТВОЯ ИГРА.<br/><span>ТВОИ ПРАВИЛА.</span></h1>
        <p className="hero-description">Место, где каждый матч — событие. Выбирай игровую зону, собирай команду и погружайся в игру на максимум.</p>
        <div className="hero-actions"><button className="btn btn-primary" onClick={() => navigate('booking')}>Забронировать место <ArrowRight size={18}/></button><a className="btn btn-ghost" href="#zones">Исследовать клуб <ArrowDown size={17}/></a></div>
        <div className="hero-stats"><div><strong>37</strong><span>ИГРОВЫХ ПК</span></div><div><strong>10</strong><span>ИГРОВЫХ ЗОН</span></div><div><strong>2</strong><span>PLAYSTATION 5</span></div></div>
      </div>
      <div className="hero-visual"><div className="hero-image"/><div className="image-overlay"/><div className="hero-orbit orbit-a"/><div className="hero-orbit orbit-b"/><div className="hero-image-label"><span className="label-icon"><Gamepad2 size={20}/></span><div><b>READY PLAYER ONE?</b><small>ТВОЙ СЛЕДУЮЩИЙ УРОВЕНЬ ЖДЁТ</small></div></div><div className="floating-card"><span className="live-dot"/> <span>V1.0 ALPHA</span><b>ONLINE</b></div></div>
      <div className="scroll-hint"><span/> SCROLL TO EXPLORE</div>
    </section>
    <section className="ticker"><div className="ticker-track">{Array.from({length:4},(_,i)=><span key={i}>PLAY <i>✦</i> COMPETE <i>✦</i> CONNECT <i>✦</i> REPEAT <i>✦</i> CYBERФОКУС <i>✦</i></span>)}</div></section>
    <section className="section container" id="zones"><div className="section-heading"><div><div className="eyebrow">FIND YOUR ZONE</div><h2>ВЫБИРАЙ СВОЮ <span>АРЕНУ</span></h2></div><p>От мощного общего зала до приватных комнат — найди пространство под свой стиль игры.</p></div>
      <div className="zone-grid">{rooms.map((room, index)=><ZoneCard key={room.id} room={room} index={index} onBook={() => openBooking(room.id)}/>)}</div>
    </section>
    <PartyPlanner rooms={rooms} openRoom={openBooking}/>
    <GamesCatalog/>
    <section className="feature-band" id="about"><div className="container feature-inner"><div className="feature-art"><div className="feature-ring"><Headphones size={68}/><span>GG</span></div><div className="feature-chip chip-one">LOW LATENCY</div><div className="feature-chip chip-two">HIGH PERFORMANCE</div></div><div className="feature-copy"><div className="eyebrow">MORE THAN JUST A GAME</div><h2>ТВОЯ ТЕРРИТОРИЯ<br/><span>ПОБЕД.</span></h2><p>Здесь встречаются друзья, рождаются команды и случаются легендарные катки. Выбирай зону, занимай место и создавай свои игровые моменты.</p><div className="feature-points"><div><Monitor/><span><b>37 игровых ПК</b><small>Пространство для каждого</small></span></div><div><Users/><span><b>Приватные комнаты</b><small>Играй своей компанией</small></span></div><div><ShieldCheck/><span><b>Удобное бронирование</b><small>Выбирай место заранее</small></span></div></div><button className="btn btn-primary" onClick={() => navigate('booking')}>Найти свободное место <ArrowRight size={17}/></button></div></div></section>
    <section className="bottom-cta container"><div className="cta-glow"/><div className="eyebrow">YOUR NEXT MATCH STARTS HERE</div><h2>ГОТОВ <span>К ИГРЕ?</span></h2><p>Выбирай место. Зови друзей. Остальное — история.</p><button className="btn btn-primary" onClick={() => navigate('booking')}>Забронировать сейчас <ArrowRight size={18}/></button><small className="demo-note">V1.0 ALPHA · БРОНИРОВАНИЯ ТЕСТОВЫЕ</small></section>
  </main>
}

function ZoneCard({ room, index, onBook }: { room: Room; index: number; onBook: () => void }) {
  const icon = room.type === 'ps' ? <Gamepad2/> : room.id === 'stream' ? <Headphones/> : room.id.includes('trio') || room.id === 'duo' ? <Users/> : <Monitor/>
  return <article className={`zone-card accent-${room.accent} ${room.type === 'ps' ? 'console-card' : ''}`} style={{animationDelay:`${index*55}ms`}}><div className="zone-card-top"><span className="zone-tag">{room.tag}</span><span className="zone-icon">{icon}</span></div><div className="zone-card-art"><div className="art-grid"/><div className="art-glow"/>{room.type === 'ps' ? <Gamepad2 className="big-art-icon"/> : <Monitor className="big-art-icon"/>}<span className="art-number">{String(index+1).padStart(2,'0')}</span></div><div className="zone-card-content"><div className="zone-title-row"><h3>{room.name}</h3><span className="seat-count">{room.type === 'ps' ? 'PS5' : `${room.seats} ПК`}</span></div><p>{room.description}</p><div className="zone-card-bottom"><span><b>{room.price} ₽</b><small> / час · тестовый тариф</small></span><button className="icon-button" onClick={onBook} aria-label={`Забронировать ${room.name}`}><ArrowRight size={19}/></button></div></div></article>
}

function BookingPage({ rooms: allRooms, bookings, selectedRoom, setSelectedRoom, onSubmit, onBack, profileName, isAuthenticated, onOpenAuth }: { rooms: Room[]; bookings: Booking[]; selectedRoom: string; setSelectedRoom: (id: string) => void; onSubmit: (b: Booking) => Promise<void>; onBack: () => void; profileName: string; isAuthenticated: boolean; onOpenAuth: () => void }) {
  return <main className="inner-page container"><div className="page-top"><button className="back-link" onClick={onBack}>← На главную</button><div className="eyebrow">BOOK YOUR SESSION</div><h1>ВЫБЕРИ СВОЁ <span>МЕСТО</span></h1><p>Выбери игровое место, дату и время. Оплата производится с личного баланса.</p></div><BookingForm rooms={allRooms} bookings={bookings} selectedRoom={selectedRoom} setSelectedRoom={setSelectedRoom} onSubmit={onSubmit} profileName={profileName} isAuthenticated={isAuthenticated} onOpenAuth={onOpenAuth}/></main>
}

// Часовой пояс клуба: UTC+5
function getClubClock() {
  const local = new Date(Date.now() + 18000000)
  return {
    date: local.toISOString().slice(0, 10),
    time: local.toISOString().slice(11, 19)
  }
}

function getNextClubSlot() {
  const next = new Date(Date.now() + 18000000)
  next.setUTCHours(next.getUTCHours() + 1, 0, 0, 0)
  return {
    date: next.toISOString().slice(0, 10),
    time: next.toISOString().slice(11, 16)
  }
}

function BookingForm({ rooms: allRooms, selectedRoom, setSelectedRoom, onSubmit, profileName, isAuthenticated, onOpenAuth }: { rooms: Room[]; bookings: Booking[]; selectedRoom: string; setSelectedRoom: (id: string) => void; onSubmit: (b: Booking) => Promise<void>; profileName: string; isAuthenticated: boolean; onOpenAuth: () => void }) {
  const [mode,setMode] = useState<'seat'|'whole'>('seat'); const [seat,setSeat] = useState(''); const [date,setDate] = useState(() => getNextClubSlot().date); const [time,setTime] = useState(() => getNextClubSlot().time); const [hours,setHours] = useState(2); const [phone,setPhone] = useState(''); const [error,setError] = useState('')
  const room = allRooms.find(r=>r.id===selectedRoom) || allRooms[0]
  const [schedule, setSchedule] = useState<AvailabilityBooking[]>([])
  const [loadedDate, setLoadedDate] = useState('')
  const [scheduleError, setScheduleError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [clubClock, setClubClock] = useState(getClubClock)

  useEffect(() => {
    const refresh = () => setClubClock(getClubClock())
    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => window.clearInterval(timer)
  }, [])

  const isFutureSlot = (d: string, t: string) =>
    !!d && (
      d > clubClock.date ||
      (d === clubClock.date && t + ':00' > clubClock.time)
    )

  const validTime = isFutureSlot(date, time)

  // Предварительный расчёт стоимости и возврата
  const bookingTotal = room.price * hours *
    (mode === 'whole' ? room.seats : 1)

  const refundAmount = Math.floor(
    Math.round(bookingTotal * 100) * 75 / 100
  ) / 100

  // Проверяем возможность самостоятельной отмены
  const bookingStart = Date.parse(date + 'T' + time + ':00+05:00')

  const clubNow = Date.parse(
    clubClock.date + 'T' + clubClock.time + '+05:00'
  )

  const cancellationAllowed =
    bookingStart - clubNow >= 3600000

  useEffect(() => {
    if (!date || validTime || submitting) return

    const next = getNextClubSlot()

    if (date < next.date) {
      setDate(next.date)
      setTime(next.time)
    } else {
      setTime(date === next.date ? next.time : '00:00')
    }
  }, [date, time, validTime, submitting])

  // Обновляем общее расписание каждые 10 секунд
  useEffect(() => {
    let active = true
    let busy = false
    setLoadedDate('')
    setScheduleError(false)

    const refresh = async () => {
      if (!date || busy) return
      busy = true

      try {
        const data = await loadAvailability(date)
        if (active) {
          setSchedule(data)
          setLoadedDate(date)
          setScheduleError(false)
        }
      } catch {
        if (active) {
          setScheduleError(true)
          setLoadedDate('')
        }
      } finally {
        busy = false
      }
    }

    void refresh()
    const timer = window.setInterval(refresh, 10000)

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [date])

  const scheduleReady =
    !!date && loadedDate === date && !scheduleError

  const seatStatuses = useMemo(() => {
    return Object.fromEntries(
      seatNames(room).map(target => [
        target,
        scheduleReady
          ? getSeatAvailability(
              schedule, room.id, target,
              date, time, hours
            )
          : {
              taken: true,
              label: scheduleError
                ? 'Ошибка загрузки'
                : 'Загрузка...'
            }
      ])
    )
  }, [
    schedule, room, date, time,
    hours, scheduleReady, scheduleError
  ])

  const bookedTargets = seatNames(room).filter(
    target => seatStatuses[target].taken
  )
  const targets = seatNames(room); const wholeTaken = bookedTargets.length === room.seats; const freeCount = wholeTaken ? 0 : targets.filter(t=>!bookedTargets.includes(t)).length
  useEffect(()=>{setSeat('');setMode('seat')},[selectedRoom])
  const canBook = validTime && scheduleReady && (mode==='whole' ? freeCount===room.seats : !!seat && !bookedTargets.includes(seat))
  const submit = async () => {
    if (submitting) return

    if (!isAuthenticated) {
      onOpenAuth()
      return
    }

    if (!profileName.trim()) {
      setError('Укажи никнейм в личном кабинете.')
      return
    }

    if (!/^\d{10}$/.test(phone)) {
      setError('Введи полный номер телефона.')
      return
    }

    if (!canBook) {
      setError('Место недоступно на выбранное время.')
      return
    }

    setError('')
    setSubmitting(true)

    try {
      await onSubmit({
        id: crypto.randomUUID(),
        name: profileName.trim(),
        phone: '+7' + phone,
        roomId: room.id,
        target: mode === 'whole' ? 'Вся комната' : seat,
        mode,
        date,
        time,
        hours,
        created: new Date().toISOString()
      })
    } catch {
      setError('Не удалось подтвердить бронирование. Проверь личный кабинет перед повторной попыткой.')
    } finally {
      setSubmitting(false)
    }
  }
  return <div className="booking-layout"><div className="booking-main"><section className="booking-panel"><div className="panel-heading"><span className="step-number">01</span><div><h3>Игровая зона</h3><p>Выбери пространство для игры</p></div></div><div className="room-select-grid">{allRooms.map(r=><button key={r.id} className={`room-option ${selectedRoom===r.id?'selected':''}`} onClick={()=>setSelectedRoom(r.id)}><span className="room-option-icon">{r.type==='ps'?<Gamepad2/>:<Monitor/>}</span><span><b>{r.name}</b><small>{r.type==='ps'?'PlayStation 5':`${r.seats} игровых мест`}</small></span><span className="option-check">{selectedRoom===r.id&&<Check size={15}/>}</span></button>)}</div></section>
    <section className="booking-panel"><div className="panel-heading"><span className="step-number">02</span><div><h3>Формат бронирования</h3><p>Выбери место или забронируй комнату целиком</p></div></div><div className="mode-switch"><button className={mode==='seat'?'active':''} onClick={()=>setMode('seat')}><Monitor size={17}/> Отдельное место</button><button className={mode==='whole'?'active':''} onClick={()=>setMode('whole')}><Users size={17}/> Вся комната</button></div>{mode==='seat' ? <><div className="seat-legend"><span><i className="legend-free"/> Свободно</span><span><i className="legend-taken"/> Занято</span><span><i className="legend-picked"/> Выбрано</span></div><div className={`seat-grid ${room.seats>10?'large-seat-grid':''}`}>{targets.map((target,i)=>{const taken=wholeTaken||bookedTargets.includes(target);return <button key={target} disabled={taken} className={`seat ${seat===target?'picked':''} ${taken?'taken':''}`} onClick={()=>setSeat(target)}><Monitor size={17}/><b>{room.type==='ps'?'PS5':`PC-${String(i+1).padStart(2,'0')}`}</b><small style={{whiteSpace:'normal',textAlign:'center'}}>{!taken && seat===target?'Выбрано · '+seatStatuses[target].label:seatStatuses[target].label}</small></button>})}</div></> : <div className={`whole-room-box ${freeCount!==room.seats?'unavailable':''}`}><div className="whole-room-icon"><Users size={28}/></div><div><b>{room.name} целиком</b><p>{!scheduleReady?'Проверяем расписание':freeCount!==room.seats?'Некоторые места заняты на выбранный период':`Все ${room.seats} ${room.type==='ps'?'консольная зона':'мест'} будут закреплены за вами.`}</p></div><span className="availability-pill">{!scheduleReady?'Проверка':freeCount!==room.seats?'Недоступно':'Доступно'}</span></div>}</section>
    <section className="booking-panel"><div className="panel-heading"><span className="step-number">03</span><div><h3>Дата и время</h3><p>Время клуба — UTC+5 (Екатеринбург)</p></div></div><div className="datetime-grid"><label className="field-label">Дата<input type="date" min={clubClock.date} value={date} onChange={e=>setDate(e.target.value)}/></label><label className="field-label">Начало<select value={time} onChange={e=>setTime(e.target.value)}>{Array.from({length:24},(_,i)=>`${String(i).padStart(2,'0')}:00`).map(t=><option key={t} disabled={!isFutureSlot(date, t)}>{t}</option>)}</select></label><label className="field-label">Длительность<select value={hours} onChange={e=>setHours(Number(e.target.value))}>{[1,2,3,4,5,6,8,10,12].map(h=><option key={h} value={h}>{h} {h===1?'час':h<5?'часа':'часов'}</option>)}</select></label></div></section>
    <section className="booking-panel"><div className="panel-heading"><span className="step-number">04</span><div><h3>Контактные данные</h3><p>Оставь информацию для заявки</p></div></div><div className="datetime-grid">{isAuthenticated && (
      <>
        <label className="field-label">
          Имя пользователя
          <input
            value={profileName}
            placeholder="Укажи никнейм в профиле"
            readOnly
          />
        </label>
        <label className="field-label">
          Номер телефона
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <span style={{
              padding:'12px',
              fontWeight:700,
              border:'1px solid rgba(255,255,255,0.15)',
              borderRadius:10
            }}>+7</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="999 123 45 67"
              value={phone}
              maxLength={10}
              onChange={e=>setPhone(
                e.target.value.replace(/\D/g,'').slice(0,10)
              )}
              style={{width:'100%',minWidth:0}}
            />
          </div>
          <small style={{
            color:phone.length===10?'#4ade80':'#94a3b8'
          }}>
            {phone.length===10
              ? 'Номер заполнен'
              : 'Введи 10 цифр номера'}
            {' · '}{phone.length}/10
          </small>
        </label>
      </>
    )}</div>{error&&<div className="form-error">{error}</div>}{isAuthenticated && (
      <div style={{
        marginTop: 18,
        marginBottom: 16,
        padding: 16,
        borderRadius: 14,
        background: 'rgba(245,158,11,0.08)',
        border: '1px solid rgba(245,158,11,0.30)'
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 10,
          color: '#fbbf24',
          fontWeight: 700,
          fontSize: 15
        }}>
          <AlertTriangle size={19}/>
          Условия отмены бронирования
        </div>

        <p style={{
          color: '#d1d5db',
          fontSize: 14,
          lineHeight: 1.6,
          marginBottom: 10
        }}>
          Игрок может отменить бронирование не позднее
          чем за 1 час до начала игровой сессии.
          При самостоятельной отмене на внутренний
          баланс возвращается только 75% стоимости.
          При отмене администратором — 100%.
        </p>

        {validTime && (
          <div style={{
            borderTop: '1px solid rgba(245,158,11,0.2)',
            paddingTop: 12,
            color: cancellationAllowed ? '#fbbf24' : '#f87171',
            fontWeight: 600,
            fontSize: 14
          }}>
            {cancellationAllowed
              ? 'Возврат при отмене игроком: ' +
                refundAmount.toLocaleString('ru-RU', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                }) + ' ₽'
              : 'До начала менее часа. Самостоятельная отмена игроком недоступна.'}
          </div>
        )}
      </div>
    )}

    {isAuthenticated ? (
      <button className="btn btn-primary submit-booking" disabled={submitting || !canBook || phone.length !== 10 || !profileName.trim()} onClick={submit}>
        {submitting ? 'Оформляем бронирование…' : 'Сделать бронирование'} <ArrowRight size={18}/>
      </button>
    ) : (
      <button className="btn btn-primary submit-booking" onClick={onOpenAuth}>
        <User size={18}/> Войти для бронирования <ArrowRight size={18}/>
      </button>
    )}<p className="form-disclaimer">
      {isAuthenticated
        ? 'При успешном бронировании стоимость будет списана с личного баланса.'
        : 'Бронирование доступно только зарегистрированным пользователям.'}
    </p></section></div>
    <aside className="booking-summary"><div className="summary-top"><span className="eyebrow">YOUR SESSION</span><h3>ТВОЁ <span>БРОНИРОВАНИЕ</span></h3></div><div className="summary-room"><div className="summary-room-icon">{room.type==='ps'?<Gamepad2/>:<Monitor/>}</div><div><b>{room.name}</b><small>{room.type==='ps'?'PlayStation 5':`${room.seats} игровых мест`}</small></div></div><div className="summary-lines"><div><span>Формат</span><b>{mode==='whole'?'Вся комната':'Одно место'}</b></div><div><span>Место</span><b>{mode==='whole'?'Вся комната':seat?`PC ${seat.split('-').pop()}`:'Не выбрано'}</b></div><div><span>Дата</span><b>{date?new Date(`${date}T12:00:00`).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'—'}</b></div><div><span>Начало</span><b>{time}</b></div><div><span>Длительность</span><b>{hours} ч.</b></div><div><span>Доступно мест</span><b>{freeCount} / {room.seats}</b></div></div><div className="summary-total"><span>К оплате</span><strong>{bookingTotal.toLocaleString('ru-RU')} ₽</strong></div><div className="summary-safe"><ShieldCheck size={17}/><span>Оплата с личного баланса. Реальные деньги пока не используются.</span></div></aside></div>
}

function AdminPage({ adminId, removeBooking, onBack }: { adminId: string; bookings: Booking[]; removeBooking: (id:string)=>Promise<boolean>; onBack: ()=>void }) {
  return (
    <main className="inner-page container admin-page">
      <div className="page-top">
        <button className="back-link" onClick={onBack}>
          ← На главную
        </button>
        <div className="eyebrow">CONTROL CENTER · ALPHA</div>
        <h1>ПАНЕЛЬ <span>УПРАВЛЕНИЯ</span></h1>
        <p>Панель администратора клуба. Управление бронированиями и возвратами.</p>
      </div>

      <AdminBookings
        key={adminId}
        adminId={adminId}
        removeBooking={removeBooking}
      />

      <AdminUsers key={adminId} adminId={adminId}/>

      <div className="admin-footnote">
        <ShieldCheck size={17}/>
        При отмене предстоящей или активной сессии администратором клиенту возвращается 100% оплаченной стоимости.
      </div>
    </main>
  )
}

function Footer({ navigate }: { navigate: (p:'home'|'booking'|'admin')=>void }) { return <footer className="site-footer"><div className="container footer-inner"><button className="brand" onClick={()=>navigate('home')}><span className="brand-mark"><Zap size={20} fill="currentColor"/></span><span className="brand-name">cyber<span>фокус</span></span></button><span style={{textAlign:'center', lineHeight:1.8}}>
  © 2026 CyberФокус · V1.0 ALPHA
  <br/>
  Тестовая версия · Реальные платежи недоступны
</span><button className="footer-admin" onClick={()=>navigate('admin')}>Панель администратора <ArrowRight size={14}/></button></div></footer> }

export default App
