import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rooms } from '../src/data/rooms.ts'
import { buildPartyPlans, SESSION_HOURS } from '../src/lib/partyPlanner.ts'

test('2 игрока на 2 часа: общий зал, 480 ₽; DUO 720 ₽', () => {
  const plans = buildPartyPlans(rooms, 2, 2, 'seat')
  assert.equal(plans[0].room.id, 'hall')
  assert.equal(plans[0].total, 480)
  assert.equal(plans.find(plan => plan.room.id === 'duo').total, 720)
})

test('2 игрока на 2 часа: целиком DUO выгоднее выкупа зала', () => {
  const plans = buildPartyPlans(rooms, 2, 2, 'whole')
  assert.equal(plans[0].room.id, 'duo')
  assert.equal(plans[0].total, 720)
  assert.equal(plans.find(plan => plan.room.id === 'trio1').total, 1080)
  assert.equal(plans.find(plan => plan.room.id === 'hall').total, 4080)
})

test('5 игроков на 4 часа: вместимость и точное сравнение VIP/общего зала', () => {
  const seat = buildPartyPlans(rooms, 5, 4, 'seat')
  const whole = buildPartyPlans(rooms, 5, 4, 'whole')
  assert.deepEqual(seat.map(plan => plan.room.id), ['hall', 'vip1', 'vip2'])
  assert.deepEqual(whole.map(plan => plan.room.id), ['vip1', 'vip2', 'hall'])
  assert.equal(seat[0].total, 2400)
  assert.equal(whole[0].total, 4000)
  assert.equal(whole[2].total, 8160)
})

test('17 игроков: только общий зал; 18 игроков: нет вариантов', () => {
  assert.deepEqual(buildPartyPlans(rooms, 17, 1, 'seat').map(plan => [plan.room.id, plan.total]),
    [['hall', 2040]])
  assert.equal(buildPartyPlans(rooms, 18, 1, 'seat').length, 0)
})

test('не принимаем несуществующие длительности и некорректное число игроков', () => {
  for (const players of [0, -1, 1.5, Infinity, NaN]) {
    assert.deepEqual(buildPartyPlans(rooms, players, 1, 'seat'), [])
  }
  for (const hours of [0, -1, 1.5, 7, 9, 11, 13, Infinity, NaN]) {
    assert.deepEqual(buildPartyPlans(rooms, 1, hours, 'seat'), [])
  }
  assert.deepEqual(buildPartyPlans(rooms, 1, 1, 'unknown'), [])
})

test('сверка со всеми текущими тарифами, 17 размерами группы и 9 длительностями', () => {
  for (const mode of ['seat', 'whole']) {
    for (let players = 1; players <= 17; players++) {
      for (const hours of SESSION_HOURS) {
        const plans = buildPartyPlans(rooms, players, hours, mode)
        const expected = rooms.filter(room => room.type === 'pc' && room.seats >= players)
        assert.equal(plans.length, expected.length)
        for (const plan of plans) {
          const room = expected.find(room => room.id === plan.room.id)
          assert.ok(room)
          assert.equal(plan.billedSeats, mode === 'whole' ? room.seats : players)
          assert.equal(plan.total, mode === 'whole'
            ? room.price * hours * room.seats
            : rooms.find(r => r.id === room.id).price * hours * players)
        }
        assert.ok(plans.every((plan, index) => !index || plans[index - 1].total <= plan.total))
      }
    }
  }
})
