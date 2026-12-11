import { clientInfo, normalizeIpForLongTerm, normalizeUaForLongTerm } from './client-info'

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

test('long-term ip: IPv4 unchanged, IPv6 cut to its /64, IPv4-mapped IPv6 is the IPv4', () => {
  expect(normalizeIpForLongTerm('203.0.113.9')).toBe('203.0.113.9')
  expect(normalizeIpForLongTerm('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64')
  expect(normalizeIpForLongTerm('2001:0DB8:0001:0002:ffff:1:2:3')).toBe('2001:db8:1:2::/64')
  expect(normalizeIpForLongTerm('2001:db8::1')).toBe('2001:db8:0:0::/64')
  expect(normalizeIpForLongTerm('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64')
  expect(normalizeIpForLongTerm('::ffff:203.0.113.9')).toBe('203.0.113.9')
  expect(normalizeIpForLongTerm('::ffff:cb00:7109')).toBe('203.0.113.9')
  expect(normalizeIpForLongTerm('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
})

const CHROME = (v: string) =>
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Safari/537.36`

test('long-term ua: version numbers removed, browser and OS kept', () => {
  expect(normalizeUaForLongTerm(CHROME('130.0.6723.58'))).toBe(normalizeUaForLongTerm(CHROME('131.0.6778.86')))
  expect(normalizeUaForLongTerm(CHROME('130.0.6723.58'))).not.toMatch(/\d/)
  const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0'
  expect(normalizeUaForLongTerm(firefox)).not.toBe(normalizeUaForLongTerm(CHROME('130.0.6723.58')))
  expect(normalizeUaForLongTerm(CHROME('130').replace('Macintosh; Intel Mac OS X 10_15_7', 'Windows NT 10.0; Win64; x64')))
    .not.toBe(normalizeUaForLongTerm(CHROME('130')))
})
