import { addDays, taipeiDay, taipeiMonth } from './taipei-time'

test('day rolls over at 16:00 UTC', () => {
  expect(taipeiDay(new Date('2026-12-01T15:59:59Z'))).toBe('2026-12-01')
  expect(taipeiDay(new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02')
  expect(taipeiMonth(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01')
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
})
