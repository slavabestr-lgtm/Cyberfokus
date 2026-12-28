import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowDown, ArrowRight, CalendarDays, Check, ChevronDown, Clock3, Gamepad2, Headphones, Heart, Menu, Monitor, ShieldCheck, Sparkles, User, Users, X, Zap } from 'lucide-react'
import { rooms, seatNames, type Room } from './data/rooms'
import { supabase } from './lib/supabase'
import { DONATE_LABEL, DONATE_URL } from './lib/donate'
import { AuthModal } from './components/AuthModal'
import { ProfilePage } from './pages/ProfilePage'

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
  const [bookingOpen, setBookingOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profileName, setProfileName] = useState('')
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [bookings, setBookings] = useState<Booking[]>([])
  const [mobileMenu, setMobileMenu] = useState(false)
  const [toast, setToast] = useState('')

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

  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 3000); return () => window.clearTimeout(timer) }, [toast])
  useEffect(() => {
    if (page === 'admin' && !isAdmin) {
      setPage('home')
    }
  }, [page, isAdmin])

  const openBooking = (roomId = 'hall') => { setSelectedRoom(roomId); setBookingOpen(false); setPage('booking'); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  const saveBooking = async (booking: Booking) => {
    const { data, error } = await supabase
      .from('bookings')
      .insert({
        user_id: session?.user?.id ?? null,
        name: booking.name,
        phone: booking.phone,
        room_id: booking.roomId,
        target: booking.target,
        mode: booking.mode,
        booking_date: booking.date,
        booking_time: booking.time,
        hours: booking.hours,
      })
      .select('id, user_id, name, phone, room_id, target, mode, booking_date, booking_time, hours, created_at')
      .single()

    if (error) {
      setToast('Ошибка сохранения брони: ' + error.message)
      return
    }
    if (data && session?.user) {
      setBookings(current => [mapRowToBooking(data as BookingRow), ...current])
    }
    setBookingOpen(false)
    setPage(session ? 'profile' : 'home')
    setToast('Бронирование сохранено в базе!')
  }

  const removeBooking = async (id: string) => {
    const { error } = await supabase.from('bookings').delete().eq('id', id)
    if (error) {
      setToast('Не удалось удалить: ' + error.message)
      return
    }
    setBookings(current => current.filter(item => item.id !== id))
    setToast('Бронирование удалено')
  }

  const navigate = (next: PageId) => {
    if (next === 'admin' && !isAdmin) {
      setToast('Доступ к панели только у администратора')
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
    {page === 'home' ? <Home navigate={navigate} openBooking={openBooking} bookingsCount={bookings.length}/> : page === 'booking' ? <BookingPage rooms={rooms} bookings={bookings} selectedRoom={selectedRoom} setSelectedRoom={setSelectedRoom} onSubmit={saveBooking} onBack={() => navigate('home')}/> : page === 'profile' ? <ProfilePage session={session} bookings={bookings} onBack={() => navigate('home')} onOpenAuth={() => setAuthOpen(true)} onOpenBooking={() => openBooking('hall')} onToast={msg => setToast(msg)} onProfileSaved={() => loadProfileMeta(session?.user?.id)}/> : isAdmin ? <AdminPage bookings={bookings} removeBooking={removeBooking} onBack={() => navigate('home')}/> : <Home navigate={navigate} openBooking={openBooking} bookingsCount={bookings.length}/>}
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
    {bookingOpen && <BookingModal rooms={rooms} bookings={bookings} initialRoom={selectedRoom} onClose={() => setBookingOpen(false)} onSubmit={saveBooking}/>}
    {authOpen && <AuthModal session={session} onClose={() => setAuthOpen(false)} onToast={msg => setToast(msg)}/>}
    {toast && <div className="toast"><Check size={17}/>{toast}</div>}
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
      <div className="hero-visual"><div className="hero-image"/><div className="image-overlay"/><div className="hero-orbit orbit-a"/><div className="hero-orbit orbit-b"/><div className="hero-image-label"><span className="label-icon"><Gamepad2 size={20}/></span><div><b>READY PLAYER ONE?</b><small>ТВОЙ СЛЕДУЮЩИЙ УРОВЕНЬ ЖДЁТ</small></div></div><div className="floating-card"><span className="live-dot"/> <span>DEMO MODE</span><b>ONLINE</b></div></div>
      <div className="scroll-hint"><span/> SCROLL TO EXPLORE</div>
    </section>
    <section className="ticker"><div className="ticker-track">{Array.from({length:4},(_,i)=><span key={i}>PLAY <i>✦</i> COMPETE <i>✦</i> CONNECT <i>✦</i> REPEAT <i>✦</i> CYBERФОКУСДАНИЛ <i>✦</i></span>)}</div></section>
    <section className="section container" id="zones"><div className="section-heading"><div><div className="eyebrow">FIND YOUR ZONE</div><h2>ВЫБИРАЙ СВОЮ <span>АРЕНУ</span></h2></div><p>От мощного общего зала до приватных комнат — найди пространство под свой стиль игры.</p></div>
      <div className="zone-grid">{rooms.map((room, index)=><ZoneCard key={room.id} room={room} index={index} onBook={() => openBooking(room.id)}/>)}</div>
    </section>
    <section className="feature-band" id="about"><div className="container feature-inner"><div className="feature-art"><div className="feature-ring"><Headphones size={68}/><span>GG</span></div><div className="feature-chip chip-one">LOW LATENCY</div><div className="feature-chip chip-two">HIGH PERFORMANCE</div></div><div className="feature-copy"><div className="eyebrow">MORE THAN JUST A GAME</div><h2>ТВОЯ ТЕРРИТОРИЯ<br/><span>ПОБЕД.</span></h2><p>Здесь встречаются друзья, рождаются команды и случаются легендарные катки. Выбирай зону, занимай место и создавай свои игровые моменты.</p><div className="feature-points"><div><Monitor/><span><b>37 игровых ПК</b><small>Пространство для каждого</small></span></div><div><Users/><span><b>Приватные комнаты</b><small>Играй своей компанией</small></span></div><div><ShieldCheck/><span><b>Удобное бронирование</b><small>Выбирай место заранее</small></span></div></div><button className="btn btn-primary" onClick={() => navigate('booking')}>Найти свободное место <ArrowRight size={17}/></button></div></div></section>
    <section className="bottom-cta container"><div className="cta-glow"/><div className="eyebrow">YOUR NEXT MATCH STARTS HERE</div><h2>ГОТОВ <span>К ИГРЕ?</span></h2><p>Выбирай место. Зови друзей. Остальное — история.</p><button className="btn btn-primary" onClick={() => navigate('booking')}>Забронировать сейчас <ArrowRight size={18}/></button><small className="demo-note">ДЕМО-ПРОТОТИП · БРОНИРОВАНИЯ ТЕСТОВЫЕ</small></section>
  </main>
}

function ZoneCard({ room, index, onBook }: { room: Room; index: number; onBook: () => void }) {
  const icon = room.type === 'ps' ? <Gamepad2/> : room.id === 'stream' ? <Headphones/> : room.id.includes('trio') || room.id === 'duo' ? <Users/> : <Monitor/>
  return <article className={`zone-card accent-${room.accent} ${room.type === 'ps' ? 'console-card' : ''}`} style={{animationDelay:`${index*55}ms`}}><div className="zone-card-top"><span className="zone-tag">{room.tag}</span><span className="zone-icon">{icon}</span></div><div className="zone-card-art"><div className="art-grid"/><div className="art-glow"/>{room.type === 'ps' ? <Gamepad2 className="big-art-icon"/> : <Monitor className="big-art-icon"/>}<span className="art-number">{String(index+1).padStart(2,'0')}</span></div><div className="zone-card-content"><div className="zone-title-row"><h3>{room.name}</h3><span className="seat-count">{room.type === 'ps' ? 'PS5' : `${room.seats} ПК`}</span></div><p>{room.description}</p><div className="zone-card-bottom"><span><b>{room.price} ₽</b><small> / час · демо-цена</small></span><button className="icon-button" onClick={onBook} aria-label={`Забронировать ${room.name}`}><ArrowRight size={19}/></button></div></div></article>
}

function BookingPage({ rooms: allRooms, bookings, selectedRoom, setSelectedRoom, onSubmit, onBack }: { rooms: Room[]; bookings: Booking[]; selectedRoom: string; setSelectedRoom: (id: string) => void; onSubmit: (b: Booking) => void; onBack: () => void }) {
  return <main className="inner-page container"><div className="page-top"><button className="back-link" onClick={onBack}>← На главную</button><div className="eyebrow">BOOK YOUR SESSION</div><h1>ВЫБЕРИ СВОЁ <span>МЕСТО</span></h1><p>Несколько шагов — и игровая зона уже ждёт тебя. Это демонстрационное бронирование.</p></div><BookingForm rooms={allRooms} bookings={bookings} selectedRoom={selectedRoom} setSelectedRoom={setSelectedRoom} onSubmit={onSubmit}/></main>
}

function BookingForm({ rooms: allRooms, bookings, selectedRoom, setSelectedRoom, onSubmit }: { rooms: Room[]; bookings: Booking[]; selectedRoom: string; setSelectedRoom: (id: string) => void; onSubmit: (b: Booking) => void }) {
  const [mode,setMode] = useState<'seat'|'whole'>('seat'); const [seat,setSeat] = useState(''); const [date,setDate] = useState(new Date().toISOString().slice(0,10)); const [time,setTime] = useState('18:00'); const [hours,setHours] = useState(2); const [name,setName] = useState(''); const [phone,setPhone] = useState(''); const [error,setError] = useState('')
  const room = allRooms.find(r=>r.id===selectedRoom) || allRooms[0]
  const bookedTargets = useMemo(() => bookings.filter(b=>b.roomId===room.id && b.date===date && b.time===time).map(b=>b.mode==='whole'?'__whole__':b.target),[bookings,room.id,date,time])
  const targets = seatNames(room); const wholeTaken = bookedTargets.includes('__whole__'); const freeCount = wholeTaken ? 0 : targets.filter(t=>!bookedTargets.includes(t)).length
  useEffect(()=>{setSeat('');setMode('seat')},[selectedRoom])
  const canBook = mode==='whole' ? !wholeTaken && freeCount===room.seats : !!seat && !wholeTaken && !bookedTargets.includes(seat)
  const submit = () => { if(!name.trim() || !phone.trim()) {setError('Заполни имя и телефон.');return} if(!canBook){setError('Это место уже занято на выбранное время.');return} setError(''); onSubmit({id:crypto.randomUUID(),name:name.trim(),phone:phone.trim(),roomId:room.id,target:mode==='whole'?'Вся комната':seat,mode,date,time,hours,created:new Date().toISOString()}) }
  return <div className="booking-layout"><div className="booking-main"><section className="booking-panel"><div className="panel-heading"><span className="step-number">01</span><div><h3>Игровая зона</h3><p>Выбери пространство для игры</p></div></div><div className="room-select-grid">{allRooms.map(r=><button key={r.id} className={`room-option ${selectedRoom===r.id?'selected':''}`} onClick={()=>setSelectedRoom(r.id)}><span className="room-option-icon">{r.type==='ps'?<Gamepad2/>:<Monitor/>}</span><span><b>{r.name}</b><small>{r.type==='ps'?'PlayStation 5':`${r.seats} игровых мест`}</small></span><span className="option-check">{selectedRoom===r.id&&<Check size={15}/>}</span></button>)}</div></section>
    <section className="booking-panel"><div className="panel-heading"><span className="step-number">02</span><div><h3>Формат бронирования</h3><p>Выбери место или забронируй комнату целиком</p></div></div><div className="mode-switch"><button className={mode==='seat'?'active':''} onClick={()=>setMode('seat')}><Monitor size={17}/> Отдельное место</button><button className={mode==='whole'?'active':''} onClick={()=>setMode('whole')}><Users size={17}/> Вся комната</button></div>{mode==='seat' ? <><div className="seat-legend"><span><i className="legend-free"/> Свободно</span><span><i className="legend-taken"/> Занято</span><span><i className="legend-picked"/> Выбрано</span></div><div className={`seat-grid ${room.seats>10?'large-seat-grid':''}`}>{targets.map((target,i)=>{const taken=wholeTaken||bookedTargets.includes(target);return <button key={target} disabled={taken} className={`seat ${seat===target?'picked':''} ${taken?'taken':''}`} onClick={()=>setSeat(target)}><Monitor size={17}/><b>{room.type==='ps'?'PS5':`PC-${String(i+1).padStart(2,'0')}`}</b><small>{taken?'Занято':seat===target?'Выбрано':'Свободно'}</small></button>})}</div></> : <div className={`whole-room-box ${wholeTaken?'unavailable':''}`}><div className="whole-room-icon"><Users size={28}/></div><div><b>{room.name} целиком</b><p>{wholeTaken?'Комната занята на выбранное время':`Все ${room.seats} ${room.type==='ps'?'консольная зона':'мест'} будут закреплены за вами.`}</p></div><span className="availability-pill">{wholeTaken?'Занято':'Доступно'}</span></div>}</section>
    <section className="booking-panel"><div className="panel-heading"><span className="step-number">03</span><div><h3>Дата и время</h3><p>Когда планируешь играть?</p></div></div><div className="datetime-grid"><label className="field-label">Дата<input type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={e=>setDate(e.target.value)}/></label><label className="field-label">Начало<select value={time} onChange={e=>setTime(e.target.value)}>{Array.from({length:24},(_,i)=>`${String(i).padStart(2,'0')}:00`).map(t=><option key={t}>{t}</option>)}</select></label><label className="field-label">Длительность<select value={hours} onChange={e=>setHours(Number(e.target.value))}>{[1,2,3,4,5,6,8,10,12].map(h=><option key={h} value={h}>{h} {h===1?'час':h<5?'часа':'часов'}</option>)}</select></label></div></section>
    <section className="booking-panel"><div className="panel-heading"><span className="step-number">04</span><div><h3>Контактные данные</h3><p>Оставь информацию для заявки</p></div></div><div className="datetime-grid"><label className="field-label">Твоё имя<input placeholder="Как к тебе обращаться?" value={name} onChange={e=>setName(e.target.value)}/></label><label className="field-label">Телефон<input type="tel" placeholder="+7 (___) ___-__-__" value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>{error&&<div className="form-error">{error}</div>}<button className="btn btn-primary submit-booking" onClick={submit}>Создать демо-бронирование <ArrowRight size={18}/></button><p className="form-disclaimer">Это демонстрация интерфейса. Заявка сохраняется только в этом браузере и не отправляется в клуб.</p></section></div>
    <aside className="booking-summary"><div className="summary-top"><span className="eyebrow">YOUR SESSION</span><h3>ТВОЁ <span>БРОНИРОВАНИЕ</span></h3></div><div className="summary-room"><div className="summary-room-icon">{room.type==='ps'?<Gamepad2/>:<Monitor/>}</div><div><b>{room.name}</b><small>{room.type==='ps'?'PlayStation 5':`${room.seats} игровых мест`}</small></div></div><div className="summary-lines"><div><span>Формат</span><b>{mode==='whole'?'Вся комната':'Одно место'}</b></div><div><span>Место</span><b>{mode==='whole'?'Вся комната':seat?`PC ${seat.split('-').pop()}`:'Не выбрано'}</b></div><div><span>Дата</span><b>{date?new Date(`${date}T12:00:00`).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'—'}</b></div><div><span>Начало</span><b>{time}</b></div><div><span>Длительность</span><b>{hours} ч.</b></div><div><span>Доступно мест</span><b>{freeCount} / {room.seats}</b></div></div><div className="summary-total"><span>Демо-стоимость</span><strong>{(room.price*hours*(mode==='whole'?room.seats:1)).toLocaleString('ru-RU')} ₽</strong></div><div className="summary-safe"><ShieldCheck size={17}/><span>Без оплаты. Тестовая заявка для демонстрации.</span></div></aside></div>
}

function BookingModal({ rooms: allRooms, bookings, initialRoom, onClose, onSubmit }: { rooms: Room[]; bookings: Booking[]; initialRoom: string; onClose: () => void; onSubmit: (b: Booking) => void }) {
  const [roomId,setRoomId]=useState(initialRoom);const [mode,setMode]=useState<'seat'|'whole'>('seat');const [target,setTarget]=useState('');const [date,setDate]=useState(new Date().toISOString().slice(0,10));const [time,setTime]=useState('18:00');const [hours,setHours]=useState(2);const [name,setName]=useState('');const [phone,setPhone]=useState('');const [error,setError]=useState('')
  const room=allRooms.find(r=>r.id===roomId)||allRooms[0];const booked=bookings.filter(b=>b.roomId===roomId&&b.date===date&&b.time===time);const isWhole=booked.some(b=>b.mode==='whole');const targets=seatNames(room);const occupied=booked.filter(b=>b.mode==='seat').map(b=>b.target);const free=targets.filter(t=>!occupied.includes(t));const available= !isWhole && (mode==='whole'?free.length===room.seats:!!target&&free.includes(target))
  const submit=()=>{if(!name.trim()||!phone.trim()){setError('Укажи имя и телефон.');return}if(!available){setError('Выбранный вариант уже занят.');return}onSubmit({id:crypto.randomUUID(),name:name.trim(),phone:phone.trim(),roomId,target:mode==='whole'?'Вся комната':target,mode,date,time,hours,created:new Date().toISOString()})}
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div className="booking-modal"><div className="modal-head"><div><div className="eyebrow">QUICK BOOKING</div><h2>ЗАБРОНИРОВАТЬ <span>МЕСТО</span></h2></div><button className="modal-close" onClick={onClose}><X/></button></div><div className="modal-content"><label className="field-label">Игровая зона<select value={roomId} onChange={e=>{setRoomId(e.target.value);setTarget('')}}>{allRooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><div className="mode-switch compact"><button className={mode==='seat'?'active':''} onClick={()=>setMode('seat')}>Отдельное место</button><button className={mode==='whole'?'active':''} onClick={()=>setMode('whole')}>Вся комната</button></div>{mode==='seat'&&<div className="modal-seats">{targets.map((t,i)=><button key={t} disabled={isWhole||occupied.includes(t)} className={target===t?'picked':''} onClick={()=>setTarget(t)}>{room.type==='ps'?'PS5':`PC ${i+1}`}</button>)}</div>}<div className="datetime-grid"><label className="field-label">Дата<input type="date" min={new Date().toISOString().slice(0,10)} value={date} onChange={e=>setDate(e.target.value)}/></label><label className="field-label">Время<select value={time} onChange={e=>setTime(e.target.value)}>{Array.from({length:24},(_,i)=>`${String(i).padStart(2,'0')}:00`).map(t=><option key={t}>{t}</option>)}</select></label></div><label className="field-label">Продолжительность<select value={hours} onChange={e=>setHours(Number(e.target.value))}>{[1,2,3,4,5,6,8,10,12].map(h=><option key={h} value={h}>{h} ч.</option>)}</select></label><div className="datetime-grid"><label className="field-label">Имя<input value={name} onChange={e=>setName(e.target.value)} placeholder="Твоё имя"/></label><label className="field-label">Телефон<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Номер телефона"/></label></div>{error&&<div className="form-error">{error}</div>}<div className="modal-total"><span>Демо-стоимость</span><b>{(room.price*hours*(mode==='whole'?room.seats:1)).toLocaleString('ru-RU')} ₽</b></div><button className="btn btn-primary submit-booking" disabled={!available} onClick={submit}>{available?'Подтвердить демо-бронирование':'Выбранное место недоступно'} <ArrowRight size={17}/></button><p className="form-disclaimer">Демонстрационная заявка. Реального бронирования и оплаты нет.</p></div></div></div>
}

function AdminPage({ bookings, removeBooking, onBack }: { bookings: Booking[]; removeBooking: (id:string)=>void; onBack: ()=>void }) {
  const today=new Date().toISOString().slice(0,10);const todayBookings=bookings.filter(b=>b.date===today);const pcCount=rooms.filter(r=>r.type==='pc').reduce((n,r)=>n+r.seats,0)
  return <main className="inner-page container admin-page"><div className="page-top"><button className="back-link" onClick={onBack}>← На главную</button><div className="eyebrow">CONTROL CENTER · DEMO</div><h1>ПАНЕЛЬ <span>УПРАВЛЕНИЯ</span></h1><p>Демонстрационный интерфейс администратора клуба. Данные хранятся в локальном браузере.</p></div><div className="admin-stats"><div className="admin-stat"><span>Всего бронирований</span><b>{bookings.length}</b><small>За всё время</small></div><div className="admin-stat"><span>На сегодня</span><b>{todayBookings.length}</b><small>Заявки на текущую дату</small></div><div className="admin-stat"><span>Игровых ПК</span><b>{pcCount}</b><small>Во всех компьютерных зонах</small></div><div className="admin-stat"><span>PS5-комнаты</span><b>02</b><small>Консольные зоны</small></div></div><section className="admin-table-wrap"><div className="table-heading"><div><h3>Последние бронирования</h3><p>Тестовые заявки, созданные через сайт</p></div><span className="demo-label">DEMO DATA</span></div>{bookings.length===0?<div className="empty-state"><CalendarDays size={34}/><b>Пока нет бронирований</b><p>Создай тестовую заявку на сайте — она появится здесь.</p><button className="btn btn-primary" onClick={onBack}>Перейти к бронированию</button></div>:<div className="table-scroll"><table><thead><tr><th>Клиент</th><th>Зона</th><th>Дата и время</th><th>Длительность</th><th>Формат</th><th></th></tr></thead><tbody>{[...bookings].reverse().map(b=>{const r=rooms.find(x=>x.id===b.roomId);return <tr key={b.id}><td><b>{b.name}</b><small>{b.phone}</small></td><td>{r?.name}<small>{b.target}</small></td><td>{new Date(`${b.date}T12:00:00`).toLocaleDateString('ru-RU')}<small>{b.time}</small></td><td>{b.hours} ч.</td><td><span className="table-status">{b.mode==='whole'?'Вся комната':'Отдельное место'}</span></td><td><button className="delete-booking" onClick={()=>removeBooking(b.id)} aria-label="Удалить бронь"><X size={16}/></button></td></tr>})}</tbody></table></div>}</section><div className="admin-footnote"><ShieldCheck size={17}/> Это демо-панель: данные доступны только в текущем браузере. Для реального запуска понадобится сервер и база данных.</div></main>
}

function Footer({ navigate }: { navigate: (p:'home'|'booking'|'admin')=>void }) { return <footer className="site-footer"><div className="container footer-inner"><button className="brand" onClick={()=>navigate('home')}><span className="brand-mark"><Zap size={20} fill="currentColor"/></span><span className="brand-name">cyber<span>фокус</span></span></button><span>© 2026 cyberфокус · CLUB PLATFORM</span><button className="footer-admin" onClick={()=>navigate('admin')}>Панель администратора <ArrowRight size={14}/></button></div></footer> }

export default App
