import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Gamepad2, Heart, Plus, Search, X } from 'lucide-react'
import {
  addWish, findGames, gameGenres, hasWish, MAX_WISH_TITLE, MAX_WISHES,
  readWishes, removeWish, saveWishes,
} from '../lib/gameWishlist'
import type { GameGenre, WishStorage } from '../lib/gameWishlist'
import '../styles/games-catalog.css'

function browserStorage(): WishStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

const errors = {
  invalid: 'Введи название игры, от 1 до 80 символов.',
  duplicate: 'Эта игра уже в твоём списке.',
  limit: 'В списке уже 20 игр. Удали одну, чтобы добавить другую.',
}

export function GamesCatalog() {
  const uid = useId()
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState<GameGenre | ''>('')
  const [items, setItems] = useState(() => readWishes(browserStorage()))
  const [customTitle, setCustomTitle] = useState('')
  const [message, setMessage] = useState('')
  const [formError, setFormError] = useState('')
  const [storageFailed, setStorageFailed] = useState(false)
  const filtered = findGames(query, genre)

  function updateList(next: string[], successMessage: string) {
    setItems(next)
    const saved = saveWishes(browserStorage(), next)
    setStorageFailed(!saved)
    setMessage(successMessage)
    setFormError('')
  }

  function addToList(title: string, fromForm = false) {
    const result = addWish(items, title)
    if (!result.ok) {
      if (fromForm) setFormError(errors[result.reason])
      else setMessage(errors[result.reason])
      return
    }
    updateList(result.items, 'Игра добавлена в твой список.')
    if (fromForm) setCustomTitle('')
  }

  function submitWish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    addToList(customTitle, true)
  }

  return (
    <section className="section container cf-games" id="games" aria-labelledby={uid + '-title'}>
      <div className="section-heading cf-games-head">
        <div>
          <div className="eyebrow"><Gamepad2 size={18} aria-hidden="true" /> GAME LIBRARY</div>
          <h2 id={uid + '-title'}>ВЫБИРАЙ <span>ИГРЫ</span></h2>
        </div>
        <p>Посмотри примеры и собери список игр, в которые хотелось бы поиграть.</p>
      </div>
      <p className="cf-games-demo-note"><strong>Демо-каталог.</strong> Игры приведены в качестве примеров; их наличие в клубе не подтверждено.</p>
      <div className="cf-games-layout">
        <div className="cf-games-catalog">
          <div className="cf-games-filters">
            <label htmlFor={uid + '-search'}>
              Поиск игр
              <span className="cf-games-search-wrap">
                <Search size={17} aria-hidden="true" />
                <input id={uid + '-search'} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Название, например CS2" maxLength={100} />
              </span>
            </label>
            <label htmlFor={uid + '-genre'}>
              Жанр
              <select id={uid + '-genre'} value={genre} onChange={event => setGenre(event.target.value as GameGenre | '')}>
                <option value="">Все жанры</option>
                {gameGenres.map(value => <option value={value} key={value}>{value}</option>)}
              </select>
            </label>
          </div>
          <p className="cf-games-count" aria-live="polite">Найдено примеров: {filtered.length}</p>
          {filtered.length ? (
            <div className="cf-games-grid">
              {filtered.map(game => {
                const included = hasWish(items, game.title)
                return (
                  <article className="cf-games-card" key={game.title}>
                    <div className="cf-games-card-art" aria-hidden="true">
                      <Gamepad2 strokeWidth={1.3} size={48} />
                      <span>ПРИМЕР</span>
                    </div>
                    <div className="cf-games-card-body">
                      <div><small>{game.genre}</small><h3>{game.title}</h3></div>
                      <button
                        type="button"
                        className={'cf-games-action' + (included ? ' cf-games-action-active' : '')}
                        aria-pressed={included}
                        aria-label={(included ? 'Убрать из списка: ' : 'Добавить в список: ') + game.title}
                        onClick={() => included
                          ? updateList(removeWish(items, game.title), 'Игра удалена из твоего списка.')
                          : addToList(game.title)}
                      >
                        {included ? <Check size={16} aria-hidden="true"/> : <Plus size={16} aria-hidden="true"/>}
                        {included ? 'В списке' : 'Хочу играть'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="cf-games-empty">
              <strong>Примеров не найдено</strong>
              <p>Попробуй другой запрос или добавь название игры в свой список.</p>
              <button type="button" className="cf-games-action" onClick={() => { setGenre(''); setQuery('') }}>Сбросить фильтры</button>
            </div>
          )}
        </div>
        <aside className="cf-games-wish-panel" aria-label="Личный список желаемых игр">
          <div className="cf-games-wish-heading">
            <span className="cf-games-wish-icon"><Heart size={20} aria-hidden="true"/></span>
            <div><h3>Хочу поиграть</h3><span>{items.length} из {MAX_WISHES}</span></div>
          </div>
          <p className="cf-games-help">Список сохраняется в этом браузере, но не отправляется администратору. На общем устройстве его могут увидеть другие.</p>
          <form onSubmit={submitWish} className="cf-games-custom-form">
            <label htmlFor={uid + '-custom'}>
              Нет нужной игры?
              <input
                id={uid + '-custom'} value={customTitle}
                onChange={event => { setCustomTitle(event.target.value); setFormError('') }}
                placeholder="Только название игры" maxLength={MAX_WISH_TITLE}
                aria-invalid={Boolean(formError)}
                aria-describedby={formError ? uid + '-error' : undefined}
              />
            </label>
            <button type="submit" className="cf-games-action"><Plus size={16} aria-hidden="true"/> Добавить в список</button>
            {formError && <p className="cf-games-error" role="alert" id={uid + '-error'}>{formError}</p>}
          </form>
          {storageFailed && <p className="cf-games-error" role="status">Браузер не даёт сохранить список. Изменения действуют только пока открыт этот раздел.</p>}
          {items.length > 0 ? (
            <ul className="cf-games-wish-list">
              {items.map(title => (
                <li key={title}>
                  <span>{title}</span>
                  <button type="button" className="cf-games-remove" aria-label={'Удалить из списка: ' + title} onClick={() => updateList(removeWish(items, title), 'Игра удалена из твоего списка.')}>
                    <X size={17} aria-hidden="true"/>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="cf-games-wish-empty">Пока пусто. Добавь игру из каталога или впиши своё название.</p>}
          <p aria-live="polite" className="cf-games-feedback">{message}</p>
        </aside>
      </div>
    </section>
  )
}
