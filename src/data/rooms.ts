export type Room = { id: string; name: string; type: 'pc' | 'ps'; seats: number; description: string; tag: string; price: number; accent: string }

export const rooms: Room[] = [
  { id: 'hall', name: 'Общий зал', type: 'pc', seats: 17, description: '17 мощных игровых станций в общем пространстве.', tag: 'MAIN AREA', price: 120, accent: 'blue' },
  { id: 'vip1', name: 'VIP-комната 01', type: 'pc', seats: 5, description: 'Приватная атмосфера для своей команды.', tag: 'PRIVATE', price: 200, accent: 'purple' },
  { id: 'vip2', name: 'VIP-комната 02', type: 'pc', seats: 5, description: 'Пять отдельных игровых мест и личное пространство.', tag: 'PRIVATE', price: 200, accent: 'purple' },
  { id: 'trio1', name: 'TRIO 01', type: 'pc', seats: 3, description: 'Небольшая комната для игры втроём.', tag: 'SQUAD', price: 180, accent: 'pink' },
  { id: 'trio2', name: 'TRIO 02', type: 'pc', seats: 3, description: 'Соберите команду и играйте вместе.', tag: 'SQUAD', price: 180, accent: 'pink' },
  { id: 'stream', name: 'Стримерская', type: 'pc', seats: 1, description: 'Отдельное пространство для контента и трансляций.', tag: 'CREATOR', price: 250, accent: 'orange' },
  { id: 'solo', name: 'SOLO', type: 'pc', seats: 1, description: 'Личное пространство для полного фокуса.', tag: 'FOCUS', price: 160, accent: 'green' },
  { id: 'duo', name: 'DUO', type: 'pc', seats: 2, description: 'Играйте вдвоём в отдельной комнате.', tag: 'DUO', price: 180, accent: 'cyan' },
  { id: 'ps1', name: 'PlayStation 5 — 01', type: 'ps', seats: 1, description: 'Консольная зона с большим экраном.', tag: 'CONSOLE', price: 250, accent: 'blue' },
  { id: 'ps2', name: 'PlayStation 5 — 02', type: 'ps', seats: 1, description: 'Отдельная PS5-комната для вашей компании.', tag: 'CONSOLE', price: 250, accent: 'blue' },
]

export const seatNames = (room: Room) => Array.from({ length: room.seats }, (_, i) => `${room.id}-${i + 1}`)
