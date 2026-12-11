export type ContactKind = 'url' | 'email' | 'phone' | 'tw_id' | 'social' | 'address'

const DASHES = /[‐-―−]/g
const INVISIBLE = /[­​-‏⁠﻿]/g
const CN_DIGITS: Record<string, string> = {
  零: '0', 〇: '0', '○': '0', 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9',
}
const TLDS =
  'com|net|org|tw|edu|gov|io|co|me|cc|tv|info|biz|app|dev|xyz|us|jp|ly|gl|ai|link|site|top|shop|online'

function fold(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(INVISIBLE, '').replace(DASHES, '-')
}

// NFKC, lower-case, and drop spaces, hyphens, dots and parentheses between digits,
// so "0912 345-678" and full-width "０９１２－３４５－６７８" collapse to one digit run.
export function normalizeForScan(s: string): string {
  return fold(s)
    .replace(/\((\d+)\)/g, '$1')
    .replace(/(?<=\d)[\s\-.]+(?=\d)/g, '')
}

// Text for phone / ID scans: folded, Chinese numerals mapped to digits, brackets dropped.
function digitText(s: string): string {
  return fold(s)
    .replace(/[零〇○一二三四五六七八九]/g, (c) => CN_DIGITS[c])
    .replace(/[()[\]]/g, '')
}

function deobfuscate(t: string): string {
  return t
    .replace(/\s*[[(]\s*(?:dot|\.)\s*[\])]\s*/g, '.')
    .replace(new RegExp(`\\s+dot\\s+(?=(?:${TLDS})(?![a-z0-9]))`, 'g'), '.')
    .replace(new RegExp(`(?<=[a-z0-9-])\\s+\\.\\s*(?=(?:${TLDS})(?![a-z0-9]))`, 'g'), '.')
    .replace(/\s*[[(]\s*at\s*[\])]\s*/g, '@')
}

const URL_RE = new RegExp(
  `https?:\\/\\/|www\\.|(?<![@a-z0-9._-])[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})(?![a-z0-9])`,
)
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/
// Separators allowed between the digits of a contact number. Whitespace-like
// separators may repeat; a dot only stands alone, so decimals never join up.
// Matches must start at the start of a digit run and end at the end of one, so a
// neighbouring number separated by whitespace cannot hide a contact number and
// plain number lists ("100 90 80 70 60") are not mistaken for one.
const SEP = String.raw`(?:\.|[\s\-_/,、・•*~|:;+=]+)`
const DIG = `(?:${SEP}?\\d)`
const PHONE_RE = new RegExp(
  `(?<!\\d)(?:\\+?886(?:${SEP}?0)?${DIG}{9}|0${SEP}?9${DIG}{8}|0[2-8]${DIG}{7,8})(?!\\d)`,
)
const TW_ID_RE = new RegExp(`(?<![a-z])[a-z]${SEP}?[12]${DIG}{8}(?!\\d)`)
// A platform word, then an optional "id"/"帳號"/"是"/colon, then a handle-like ASCII
// token (4+ characters with a digit, "_", "." or "#", and not just a short number such as
// a year), or the older "platform: anything" form, or "@handle" (spaces allowed after @).
const PLATFORM = String.raw`(?<![a-z])(?:ig|instagram|line|fb|facebook|telegram|tg|wechat|whatsapp|discord|dc|threads|twitter)|微信|賴`
const HANDLE = String.raw`(?<![a-z0-9_.#])(?=[a-z0-9_.#]*[0-9_.#])(?!\d{1,4}(?:\.\d+)?(?![a-z0-9_.#]))[a-z0-9_.#]{4,}`
const SOCIAL_RE = new RegExp(
  String.raw`(?<![a-z])(?:ig|instagram|line|fb|facebook|telegram|tg|wechat|whatsapp|discord|threads)(?:\s*id)?\s*[:：]\s*\S` +
    String.raw`|微信\s*[:：]?\s*[a-z0-9_-]{3,}` +
    `|(?:${PLATFORM})(?:\\s*(?:id|帳號|账号|是|[:：]))*\\s*${HANDLE}` +
    String.raw`|(?<![a-z0-9._])@\s*[a-z0-9._]{3,}`,
)
const ADDRESS_RE = /[路街]\s*\d+\s*(?:號|巷|弄)|\d+\s*[巷弄]\s*\d*\s*[弄號]|段\s*\d+\s*號/

// A full date (2025/03/01, 2024-09-01, 2026.09.12); blanked before the phone scan so a
// date range ("2025/03/01 - 2025/03/20") does not read as one long number.
const DATE_RE = /(?<!\d)(?:19|20)\d{2}[/.-]\d{1,2}[/.-]\d{1,2}(?!\d)/g

export function findContacts(s: string): ContactKind[] {
  const t = deobfuscate(fold(s))
  const n = digitText(s)
  const out: ContactKind[] = []
  if (URL_RE.test(t)) out.push('url')
  if (EMAIL_RE.test(t)) out.push('email')
  if (PHONE_RE.test(n.replace(DATE_RE, ' '))) out.push('phone')
  if (TW_ID_RE.test(n)) out.push('tw_id')
  if (SOCIAL_RE.test(t)) out.push('social')
  if (ADDRESS_RE.test(t)) out.push('address')
  return out
}

// Always an ad, whatever the context.
const AD_KEYWORDS = [
  '補習班招生', '加賴', '加line', '折扣碼', '免費諮詢', '私訊我',
  'promo code', 'essay writing service', 'dm me',
].map((k) => k.replace(/\s+/g, ''))
// Words a student may use in an ordinary story ("我沒有找代辦"); an ad only together
// with a solicitation word.
const AD_CONTEXT_WORDS = ['代辦', '代寫', '優惠', 'discount']
const SOLICIT_CJK = /找我|聯絡|聯繫|私訊|加(?:我|賴|line|好友|ig|微信)|歡迎|洽詢|請洽|來洽|諮詢|報名/
const SOLICIT_EN = /\b(?:contact|dm|message me|inbox me)\b/

export function hasAdKeyword(s: string): boolean {
  const spaced = normalizeForScan(s)
  const t = spaced.replace(/\s+/g, '')
  if (AD_KEYWORDS.some((k) => t.includes(k))) return true
  return AD_CONTEXT_WORDS.some((k) => t.includes(k)) && (SOLICIT_CJK.test(t) || SOLICIT_EN.test(spaced))
}
