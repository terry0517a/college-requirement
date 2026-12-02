import { clientInfo } from './client-info'

test('ip: first of x-forwarded-for, else x-real-ip, else null', () => {
  expect(clientInfo(new Headers({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' })).ip).toBe('1.2.3.4')
  expect(clientInfo(new Headers({ 'x-real-ip': '2001:db8::1' })).ip).toBe('2001:db8::1')
  expect(clientInfo(new Headers()).ip).toBeNull()
})

test('country: only two capital letters', () => {
  expect(clientInfo(new Headers({ 'x-vercel-ip-country': 'TW' })).country).toBe('TW')
  expect(clientInfo(new Headers({ 'x-vercel-ip-country': 'tw1' })).country).toBeNull()
})

test('ua is truncated to 300 characters', () => {
  expect(clientInfo(new Headers({ 'user-agent': 'x'.repeat(500) })).ua).toHaveLength(300)
  expect(clientInfo(new Headers()).ua).toBe('')
})
