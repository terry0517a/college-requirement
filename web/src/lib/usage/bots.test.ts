import { isBot } from './bots'

test('bots and empty UA are excluded; a normal browser is not', () => {
  expect(isBot('')).toBe(true)
  expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true)
  expect(isBot('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36')).toBe(false)
})
