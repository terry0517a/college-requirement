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

  test.each([
    '我的電話 1 0912345678', '電話 0912345678 2024年', '電話 0912345678 15', '0912345678\n115',
  ])('phone next to another digit run: %j', (s) => expect(findContacts(s)).toEqual(['phone']))

  test.each(['身分證 A123456789 2024', 'A123456789 15', '2024 A123456789'])(
    'ID next to another digit run: %j', (s) => expect(findContacts(s)).toEqual(['tw_id']))

  test.each([
    '0912/345/678', '0912_345_678', '0912,345,678', '0912、345、678', '0912\u200b345\u200b678', '(+886)912345678',
    '+886 (0)912 345 678', '0912・345・678', '0912•345•678', '[0912]345678', '零九一二三四五六七八',
  ])('other separators and Chinese digits: %j', (s) => expect(findContacts(s)).toEqual(['phone']))

  test.each([
    ['example dot com', ['url']], ['example[.]com', ['url']], ['example(dot)com', ['url']],
    ['a(at)b.com', ['email']], ['a [at] b.com', ['email']], ['看 foo.ai 或 bar.link', ['url']],
  ])('obfuscated %s → %j', (s, kinds) => expect(findContacts(s)).toEqual(kinds))

  test('accepted false positive: a bare list of digits starting with 0 looks like a phone number', () => {
    expect(findContacts('0 1 2 3 4 5 6 7 8 9')).toEqual(['phone'])
  })

  test.each([
    'SAT 1520 ACT 34 GPA 3.95 rank 5', '錄取率 0.5 0.25 0.125 0.0625', '面試 09:30 在 2號館', '2026.09.12 面試',
    '學測 國13 英14 數A15 自15 社14', '我在 2024 年 3 月 15 日面試，共 120 人', '第一二三志願都上了',
  ])('not a contact (extra): %s', (s) => expect(findContacts(s)).toEqual([]))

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
