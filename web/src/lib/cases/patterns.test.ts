import { describe, expect, test } from 'vitest'
import { findContacts, hasAdKeyword, normalizeForScan } from './patterns'

describe('findContacts', () => {
  test.each([
    ['請看 https://example.com/x', ['url']],
    ['www.example.com 有資料', ['url']],
    ['寄到 a.b@example.com', ['email']],
    ['電話 0912345678', ['phone']],
    ['０９１２－３４５－６７８', ['phone']],
    ['0912 345 678', ['phone']],
    ['(02) 2345-6789', ['phone']],
    ['+886 912 345 678', ['phone']],
    ['身分證 A123456789', ['tw_id']],
    ['IG: some_user', ['social']],
    ['line : abc123', ['social']],
    ['@someone_99 找我', ['social']],
    ['台北市大安區羅斯福路四段1號', ['address']],
    ['中山路 12 巷 3 弄 5 號', ['address']],
  ])('%s → %j', (s, kinds) => expect(findContacts(s)).toEqual(kinds))

  test.each([
    '學測 國13 英14 數A15 自15，一階通過',
    'SAT 1520, GPA 3.9, applied RD',
    '面試問了 3 題，約 20 分鐘',
    '115 學年度個人申請',
    '我參加了 2024 年的科展並得到第 2 名',
    '準備了 6 個月',
    '系上有 120 人申請',
  ])('not a contact: %s', (s) => expect(findContacts(s)).toEqual([]))

  test('several kinds come back de-duplicated in fixed order', () => {
    expect(findContacts('0912345678 a@b.com https://x.io')).toEqual(['url', 'email', 'phone'])
  })
})

test('normalizeForScan folds width, case and digit separators', () => {
  expect(normalizeForScan('ＡＢＣ ０９１２－３４５ 678')).toBe('abc 0912345678')
})

test('ads', () => {
  expect(hasAdKeyword('想要備審代寫可以加賴')).toBe(true)
  expect(hasAdKeyword('我自己寫備審，沒有補習')).toBe(false)
  expect(hasAdKeyword('Use PROMO  Code now')).toBe(true)
})
