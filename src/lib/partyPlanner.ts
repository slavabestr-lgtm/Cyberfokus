import type { Room } from '../data/rooms'

export const SESSION_HOURS = [1, 2, 3, 4, 5, 6, 8, 10, 12] as const
export type PartyMode = 'seat' | 'whole'

export type PartyPlan = {
  room: Room
  billedSeats: number
  total: number
}

// This is an estimate based on the same demo rates and hourly durations
// as BookingForm, not a reservation or a query for live availability.
export function buildPartyPlans(
  rooms: readonly Room[],
  players: number,
  hours: number,
  mode: PartyMode,
): PartyPlan[] {
  if (
    !Number.isSafeInteger(players) ||
    players < 1 ||
    !SESSION_HOURS.some(value => value === hours) ||
    (mode !== 'seat' && mode !== 'whole')
  ) return []

  return rooms
    .filter(room =>
      room.type === 'pc' &&
      Number.isSafeInteger(room.seats) &&
      room.seats >= players &&
      Number.isFinite(room.price) &&
      room.price >= 0
    )
    .map(room => {
      const billedSeats = mode === 'whole' ? room.seats : players
      return {
        room,
        billedSeats,
        total: room.price * hours * billedSeats,
      }
    })
    .sort((a, b) => a.total - b.total || a.room.seats - b.room.seats)
}
