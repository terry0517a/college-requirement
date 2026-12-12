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

  test('a spaced single-digit list is no longer taken for a phone number', () => {
    expect(findContacts('0 1 2 3 4 5 6 7 8 9')).toEqual([])
  })

  test.each([
    '0912*345*678', '0912~345~678', '0912|345|678', '0912:345:678', '0912;345;678', '0912+345+678', '0912=345=678', '○九一二三四五六七八', '〇九一二三四五六七八',
  ])('more separators: %s', (s) => expect(findContacts(s)).toEqual(['phone']))
  test.each([
    '0 9 1 2 3 4 5 6 7 8', '0 9 12 345 678', '0 912 345 678', '3 0 9 1 2 3 4 5 6 7 8',
    '0 9 1 2 3 4 5 6 7 8 9', '100 90 80 70 60 0 9 1 2 3 4 5 6 7 8',
  ])('spaced-out mobile number: %s', (s) => expect(findContacts(s)).toEqual(['phone']))
  test('spaced-out ID', () => expect(findContacts('A 1 2 3 4 5 6 7 8 9')).toEqual(['tw_id']))
  test('spaced dot in a domain', () => expect(findContacts('example . com')).toEqual(['url']))

  test.each([
    '2020 2021 2022', '2019, 2020, 2021', '2020\n2021\n2022', 'SAT 1500 1510 1520', 'SAT 1400 1450 1500',
    'scores: 1520 1550 1480', '1000 2000 3000', '10 20 30 40 50', '100 90 80 70 60',
    '我考了 100 90 80 70 60 50 分，0 分', '成績 0 13 14 15 15 14 13', '學測 15 15 15 14 15 13 20',
    'AP 5 5 4 5 3 5 5 4 5', 'GPA 4.0 4.0 3.9 3.8', '2019 0 2020 0 2021 1 2022 2',
  ])('number list is not a contact: %j', (s) => expect(findContacts(s)).toEqual([]))

  test.each([
    'SAT 1520 ACT 34 GPA 3.95 rank 5', '錄取率 0.5 0.25 0.125 0.0625', '面試 09:30 在 2號館', '2026.09.12 面試',
    '學測 國13 英14 數A15 自15 社14', '我在 2024 年 3 月 15 日面試，共 120 人', '第一二三志願都上了',
  ])('not a contact (extra): %s', (s) => expect(findContacts(s)).toEqual([]))

  test.each([
    'IG abc_1234', '我的ig是 abc_1234', 'line id abc1234', '賴 abc1234', 'telegram john_smith99',
    'discord john#1234', '找我 @ john_smith', 'IG帳號 abc.def9', 'dc john_1', '微信 wx_12345',
  ])('social handle without a colon: %s', (s) => expect(findContacts(s)).toEqual(['social']))

  test.each([
    'line up for the interview', 'IG 上看到學長姐的分享', '在 Discord 社群問問題', 'I used Line to contact my teacher',
    'threads 上很多人討論', 'line 2 of my essay', 'Washington DC 2024 trip', 'line 25 of my essay',
  ])('platform word without a handle is not a contact: %s', (s) => expect(findContacts(s)).toEqual([]))

  test.each(['2025/03/01 - 2025/03/20', '2025/04/12～2025/04/13', '2024-09-01 ~ 2025-06-30', '面試 2025/03/01-2025/03/02'])(
    'date range is not a phone number: %s', (s) => expect(findContacts(s)).toEqual([]))
  test.each(['2025/03/01 電話 0912345678', '0912345678 2025-03-01'])(
    'a phone next to a date is still a phone: %s', (s) => expect(findContacts(s)).toEqual(['phone']))

  test.each([
    '面試 @ NTU 博雅館', 'admitted @ 3.9 GPA', 'SAT @ 1520', 'studied @ home every night',
    '在 FB 2025.03.20 公布名單', '系上 IG 2024.03.01 有貼', 'line 2025.3.1 收到通知', '依賴 python3 做專題', '信賴 abc123 老師',
  ])('not a social handle: %s', (s) => expect(findContacts(s)).toEqual([]))

  test.each(['09 2019.1.12 3', '0912 2005.3.4 8'])(
    'a date inside a phone number does not hide it: %s', (s) => expect(findContacts(s)).toEqual(['phone']))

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

test.each([
  '想要備審代寫可以加賴', '留學代辦歡迎私訊我', '補習班招生中，報名有優惠', 'use promo code ABC for a discount',
  '代辦服務，請洽詢', '優惠中，找我報名', 'discount for students, contact us', 'essay writing service',
  '代寫備審，請聯絡我', '留學代辦，歡迎詢問',
])('ad with solicitation: %s', (s) => expect(hasAdKeyword(s)).toBe(true))

test.each([
  '我沒有找代辦，全部自己準備', '學校優惠方案不多，學費很貴', 'I got a tuition discount as an in-state student',
  '備審沒有代寫，都是自己寫的', 'I got a discount on the admission fee', '我參加了代辦辦的說明會但沒用',
  '和室友相處融洽，學校優惠不多',
  '我沒有找代辦，報名都是自己來', '報名費有低收入戶優惠', '沒找代辦，自己聯絡教授', '我有去代辦諮詢過但最後沒找',
  '學長姐很歡迎我，學校宿舍有優惠', '學校的學費優惠其實不多，申請過程中遇到很多困難，最後學長姐說有問題歡迎找我', 'I got a tuition discount after I had to contact the financial aid office',
])('ordinary story mentioning these words is not an ad: %s', (s) => expect(hasAdKeyword(s)).toBe(false))
