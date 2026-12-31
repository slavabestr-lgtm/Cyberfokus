import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addWish, demoGames, findGames, GAME_WISH_KEY, hasWish,
  MAX_WISHES, readWishes, removeWish, saveWishes,
} from '../src/lib/gameWishlist.ts'

function memoryStorage(initial) {
  let stored = initial ?? null
  return {
    getItem(key) { assert.equal(key, GAME_WISH_KEY); return stored },
    setItem(key, value) { assert.equal(key, GAME_WISH_KEY); stored = value },
  }
}
test('Пустой поиск возвращает все демонстрационные игры', () => {
  assert.deepEqual(findGames('', ''), demoGames)
})
test('Поиск по названию, русскому варианту и короткому названию', () => {
  assert.deepEqual(findGames(' CS2 ', '').map(x => x.title), ['Counter-Strike 2'])
  assert.deepEqual(findGames('майнкрафт', '').map(x => x.title), ['Minecraft'])
  assert.deepEqual(findGames('counter-strike', '').map(x => x.title), ['Counter-Strike 2'])
})
test('Жанр и поиск работают совместно', () => {
  assert.equal(findGames('', 'Шутеры').length, 2)
  assert.equal(findGames('Minecraft', 'Шутеры').length, 0)
  assert.equal(findGames('нет такой игры', '').length, 0)
})
test('Добавление и удаление нормализуют пробелы, регистр и Unicode', () => {
  const result = addWish([], '  Dota   2  ')
  assert.deepEqual(result, { ok: true, items: ['Dota 2'] })
  assert.equal(hasWish(result.items, 'dota 2'), true)
  assert.deepEqual(addWish(result.items, ' DOTA 2 '), { ok: false, reason: 'duplicate' })
  assert.deepEqual(removeWish(result.items, 'dota  2'), [])
  assert.equal(hasWish(['Pokémon'], 'Poke\u0301mon'), true)
})
test('Невалидные и слишком длинные названия отклоняются', () => {
  assert.deepEqual(addWish([], '   '), { ok: false, reason: 'invalid' })
  assert.deepEqual(addWish([], '---'), { ok: false, reason: 'invalid' })
  assert.deepEqual(addWish([], 'abc\u0000def'), { ok: false, reason: 'invalid' })
  assert.deepEqual(addWish([], 'a'.repeat(81)), { ok: false, reason: 'invalid' })
  assert.equal(addWish([], 'A'.repeat(80)).ok, true)
})
test('Список ограничен двадцатью играми', () => {
  const items = Array.from({ length: MAX_WISHES }, (_, index) => 'Игра ' + index)
  assert.deepEqual(addWish(items, 'Новая игра'), { ok: false, reason: 'limit' })
})
test('Данные сохраняются и восстанавливаются между открытиями', () => {
  const store = memoryStorage()
  assert.equal(saveWishes(store, ['Tekken 8']), true)
  assert.deepEqual(readWishes(store), ['Tekken 8'])
  assert.equal(saveWishes(store, []), true)
  assert.deepEqual(readWishes(store), [])
})
test('Поврежденные и неожиданно большие данные не ломают загрузку', () => {
  assert.deepEqual(readWishes(memoryStorage('{broken')), [])
  assert.deepEqual(readWishes(memoryStorage('{"bad":1}')), [])
  assert.deepEqual(readWishes(memoryStorage('a'.repeat(10001))), [])
  assert.deepEqual(readWishes(memoryStorage(JSON.stringify([1, null, {}, ' DOTA 2 ', 'dota 2', 'Minecraft', '   ']))), ['DOTA 2', 'Minecraft'])
  assert.equal(readWishes(memoryStorage(JSON.stringify(Array.from({ length: 60 }, (_, i) => 'Игра ' + i)))).length, MAX_WISHES)
})
test('Запрещенное или недоступное браузерное хранилище безопасно обрабатывается', () => {
  const blocked = {
    getItem() { throw new Error('blocked') },
    setItem() { throw new Error('blocked') },
  }
  assert.deepEqual(readWishes(blocked), [])
  assert.equal(saveWishes(blocked, ['Dota 2']), false)
  assert.deepEqual(readWishes(undefined), [])
  assert.equal(saveWishes(undefined, []), false)
})
