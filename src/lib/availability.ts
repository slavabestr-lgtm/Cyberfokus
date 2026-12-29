
import { supabase } from './supabase'

// Публичные данные о занятости
export type AvailabilityBooking = {
  room_id: string
  target: string
  mode: 'seat' | 'whole'
  booking_date: string
  booking_time: string
  hours: number
}

type Period = {
  start: number
  end: number
}

export type SeatAvailability = {
  taken: boolean
  label: string
}

// Получаем общее расписание из Supabase
export async function loadAvailability(
  date: string
): Promise<AvailabilityBooking[]> {
  const { data, error } = await supabase.rpc(
    'get_booking_availability',
    { p_date: date }
  )

  if (error) throw error

  return (data ?? []) as AvailabilityBooking[]
}

// Время клуба без смещения часового пояса
function toTimestamp(date: string, time: string) {
  return Date.parse(`${date}T${time}:00Z`)
}

// Форматируем время освобождения
function formatTime(value: number, date: string) {
  const result = new Date(value)
  const day = result.toISOString().slice(0, 10)
  const time = result.toISOString().slice(11, 16)

  if (day === date) return time

  return `${day.slice(8, 10)}.${day.slice(5, 7)} ${time}`
}

// Проверяем доступность игрового места
export function getSeatAvailability(
  bookings: AvailabilityBooking[],
  roomId: string,
  target: string,
  date: string,
  time: string,
  hours: number
): SeatAvailability {
  const start = toTimestamp(date, time)
  const end = start + hours * 3600000

  if (!Number.isFinite(start) || hours <= 0) {
    return {
      taken: true,
      label: 'Выбери дату и время',
    }
  }

  // Собираем все брони выбранного места
  const periods: Period[] = bookings
    .filter(b =>
      b.room_id === roomId &&
      (
        b.mode === 'whole' ||
        b.target === target
      )
    )
    .map(b => {
      const from = toTimestamp(
        b.booking_date,
        b.booking_time
      )

      return {
        start: from,
        end: from + b.hours * 3600000,
      }
    })
    .sort((a, b) => a.start - b.start)

  // Объединяем последовательные бронирования
  const merged: Period[] = []

  for (const period of periods) {
    const last = merged[merged.length - 1]

    if (last && period.start <= last.end) {
      last.end = Math.max(last.end, period.end)
    } else {
      merged.push({ ...period })
    }
  }

  // Ищем пересечение с выбранным временем
  const conflict = merged.find(
    p => p.start < end && p.end > start
  )

  if (conflict) {
    return {
      taken: true,
      label: conflict.start <= start
        ? `Занят до ${formatTime(conflict.end, date)}`
        : `Свободен до ${formatTime(conflict.start, date)}`,
    }
  }

  // Ищем ближайшее будущее бронирование
  const next = merged.find(p => p.start >= end)

  return {
    taken: false,
    label: next
      ? `Свободен до ${formatTime(next.start, date)}`
      : 'Свободен',
  }
}
