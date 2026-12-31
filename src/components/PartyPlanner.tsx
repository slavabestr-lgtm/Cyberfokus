import { useId, useMemo, useState } from 'react'
import { ArrowRight, Calculator, Clock3, Monitor, Users } from 'lucide-react'
import type { Room } from '../data/rooms'
import { buildPartyPlans, SESSION_HOURS, type PartyMode } from '../lib/partyPlanner'
import '../styles/partyPlanner.css'

type Props = {
  rooms: readonly Room[]
  openRoom: (id: string) => void
}

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

export function PartyPlanner({ rooms, openRoom }: Props) {
  const titleId = useId()
  const noteId = useId()
  const modeName = useId()
  const maxPlayers = Math.max(0, ...rooms
    .filter(room => room.type === 'pc' && Number.isSafeInteger(room.seats))
    .map(room => room.seats))
  const [players, setPlayers] = useState(Math.min(2, maxPlayers || 1))
  const [hours, setHours] = useState(2)
  const [mode, setMode] = useState<PartyMode>('seat')
  const selectedPlayers = Math.min(players, maxPlayers || 1)
  const plans = useMemo(
    () => buildPartyPlans(rooms, selectedPlayers, hours, mode),
    [rooms, selectedPlayers, hours, mode],
  )
  const cheapest = plans[0]?.total

  return (
    <section className="container party-planner" id="party-planner" aria-labelledby={titleId}>
      <div className="section-heading">
        <div>
          <div className="eyebrow"><Calculator size={15} aria-hidden="true" /> КАЛЬКУЛЯТОР СЕССИИ</div>
          <h2 id={titleId}>СОБЕРИ <span>КОМАНДУ</span></h2>
        </div>
        <p>Сравни стоимость игровых зон для всей компании, прежде чем выбрать дату и места.</p>
      </div>
      <div className="party-planner-layout">
        <div className="party-planner-controls" aria-describedby={noteId}>
          <div className="party-planner-label">
            <label>
              <span><Users size={17} aria-hidden="true" /> Игроков на ПК</span>
              <select
                value={selectedPlayers}
                onChange={event => setPlayers(Number(event.target.value))}
                disabled={maxPlayers === 0}
              >
                {maxPlayers === 0
                  ? <option value={1}>Нет данных</option>
                  : Array.from({ length: maxPlayers }, (_, index) =>
                    <option key={index + 1} value={index + 1}>{index + 1}</option>
                  )}
              </select>
            </label>
          </div>
          <div className="party-planner-label">
            <label>
              <span><Clock3 size={17} aria-hidden="true" /> Длительность</span>
              <select value={hours} onChange={event => setHours(Number(event.target.value))}>
                {SESSION_HOURS.map(value => <option key={value} value={value}>{value} ч.</option>)}
              </select>
            </label>
          </div>
          <fieldset className="party-planner-mode">
            <legend>Формат игровой сессии</legend>
            <label>
              <input
                type="radio"
                name={modeName}
                checked={mode === 'seat'}
                onChange={() => setMode('seat')}
              />
              <span>
                <b>Только нужные ПК</b>
                <small>Цена за отдельные места</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name={modeName}
                checked={mode === 'whole'}
                onChange={() => setMode('whole')}
              />
              <span>
                <b>Вся игровая зона</b>
                <small>Оплата за все ПК зоны</small>
              </span>
            </label>
          </fieldset>
          <p className="party-planner-note" id={noteId}>
            Это предварительный расчёт по демо-тарифам. Наличие свободных и соседних мест
            не проверяется. Бронирования не создаются.
          </p>
        </div>
        <div className="party-planner-results">
          <div className="party-planner-result-heading">
            <h3>Подходящие по вместимости зоны</h3>
            <p role="status" aria-live="polite">
              {typeof cheapest === 'number'
                ? <>От <strong>{rubles.format(cheapest)}</strong> за всю компанию</>
                : 'Нет подходящих вариантов'}
            </p>
          </div>
          {plans.length > 0 ? (
            <ul className="party-planner-options">
              {plans.map(plan => (
                <li className="party-planner-option" key={plan.room.id}>
                  <span className="party-planner-option-icon" aria-hidden="true"><Monitor size={21}/></span>
                  <div className="party-planner-option-details">
                    <div className="party-planner-option-name">
                      <strong>{plan.room.name}</strong>
                      {plan.total === cheapest && <span className="party-planner-badge">Мин. цена</span>}
                    </div>
                    <span>{plan.room.seats} ПК в зоне · {rubles.format(plan.room.price)} / ч. за ПК</span>
                    <small>{mode === 'whole'
                      ? `В расчёте ${plan.billedSeats} ПК зоны`
                      : `В расчёте ${plan.billedSeats} отдельных ПК`}</small>
                  </div>
                  <div className="party-planner-option-cost">
                    <strong>{rubles.format(plan.total)}</strong>
                    <button className="btn btn-ghost" type="button" onClick={() => openRoom(plan.room.id)}
                      aria-label={`Открыть бронирование зоны ${plan.room.name}`}>
                      Открыть зону <ArrowRight size={15} aria-hidden="true"/>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="party-planner-note">Измени параметры или проверь игровые зоны клуба.</p>}
          <p className="party-planner-note">
            На странице бронирования заново выбери дату, длительность и формат.
            {mode === 'seat' && selectedPlayers > 1 && ' Для нескольких ПК оформи отдельные бронирования.'}
            {' Итоговую цену определяет сервер.'}
          </p>
        </div>
      </div>
    </section>
  )
}
