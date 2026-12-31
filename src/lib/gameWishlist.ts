// Это демонстрационные примеры для портфолио, а не список установленных игр.
export const demoGames = [
  { title: 'Counter-Strike 2', genre: 'Шутеры', alias: 'cs2 кс2 контр страйк' },
  { title: 'Dota 2', genre: 'MOBA', alias: 'дота 2' },
  { title: 'VALORANT', genre: 'Шутеры', alias: 'валорант' },
  { title: 'Minecraft', genre: 'Песочницы', alias: 'майнкрафт' },
  { title: 'Rocket League', genre: 'Спорт', alias: 'рокет лига' },
  { title: 'TEKKEN 8', genre: 'Файтинги', alias: 'теккен 8' },
] as const

export const gameGenres = ['Шутеры', 'MOBA', 'Песочницы', 'Спорт', 'Файтинги'] as const
export type GameGenre = typeof gameGenres[number]
export const MAX_WISH_TITLE = 80
export const MAX_WISHES = 20
export const GAME_WISH_KEY = 'cyberfocus-games-wishlist-v1'
export type WishStorage = Pick<Storage, 'getItem' | 'setItem'>

export function normalizeTitle(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/gu, ' ')
}

export function titleKey(title: string): string {
  return normalizeTitle(title).toLocaleLowerCase('ru-RU')
}

export function isWishTitle(title: string): boolean {
  const clean = normalizeTitle(title)
  return clean.length <= MAX_WISH_TITLE && /[\p{L}\p{N}]/u.test(clean) &&
    !/[\p{Cc}\p{Cf}]/u.test(clean)
}

export function findGames(query: string, genre: GameGenre | '') {
  const search = titleKey(query)
  return demoGames.filter(game =>
    (!genre || game.genre === genre) &&
    (!search || titleKey([game.title, game.genre, game.alias].join(' ')).includes(search))
  )
}

export function hasWish(items: string[], title: string): boolean {
  return items.some(item => titleKey(item) === titleKey(title))
}

export type AddWishResult =
  | { ok: true; items: string[] }
  | { ok: false; reason: 'invalid' | 'duplicate' | 'limit' }

export function addWish(items: string[], input: string): AddWishResult {
  const title = normalizeTitle(input)
  if (!isWishTitle(title)) return { ok: false, reason: 'invalid' }
  if (hasWish(items, title)) return { ok: false, reason: 'duplicate' }
  if (items.length >= MAX_WISHES) return { ok: false, reason: 'limit' }
  return { ok: true, items: [...items, title] }
}

export function removeWish(items: string[], title: string): string[] {
  return items.filter(item => titleKey(item) !== titleKey(title))
}

export function readWishes(storage: WishStorage | undefined): string[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(GAME_WISH_KEY)
    if (!raw || raw.length > 10_000) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    let result: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string') continue
      const next = addWish(result, item)
      if (next.ok) result = next.items
      if (result.length >= MAX_WISHES) break
    }
    return result
  } catch {
    return []
  }
}

export function saveWishes(storage: WishStorage | undefined, items: string[]): boolean {
  if (!storage) return false
  try {
    storage.setItem(GAME_WISH_KEY, JSON.stringify(items))
    return true
  } catch {
    return false
  }
}
