export type ContactKind = 'url' | 'email' | 'phone' | 'tw_id' | 'social' | 'address'

const DASHES = /[‐-―−]/g

function fold(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(DASHES, '-')
}

// NFKC, lower-case, and drop spaces, hyphens, dots and parentheses between digits,
// so "0912 345-678" and full-width "０９１２－３４５－６７８" collapse to one digit run.
export function normalizeForScan(s: string): string {
  return fold(s)
    .replace(/\((\d+)\)/g, '$1')
    .replace(/(?<=\d)[\s\-.]+(?=\d)/g, '')
}

const URL_RE =
  /https?:\/\/|www\.|(?<![@a-z0-9._-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|tw|edu|io|co|me|cc|tv|info|app|dev|xyz|us|jp|ly|gl)(?![a-z0-9])/
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/
const PHONE_RE = /(?<![0-9])(?:\+?886|0)\d{8,9}(?![0-9])/
const TW_ID_RE = /(?<![a-z0-9])[a-z][12]\d{8}(?![0-9])/
const SOCIAL_RE =
  /(?<![a-z])(?:ig|instagram|line|fb|facebook|telegram|tg|wechat|whatsapp|discord|threads)(?:\s*id)?\s*[:：]\s*\S|微信\s*[:：]?\s*[a-z0-9_-]{3,}|(?<![a-z0-9._])@[a-z0-9._]{3,}/
const ADDRESS_RE = /[路街]\s*\d+\s*(?:號|巷|弄)|\d+\s*[巷弄]\s*\d*\s*[弄號]|段\s*\d+\s*號/

export function findContacts(s: string): ContactKind[] {
  const t = fold(s)
  const n = normalizeForScan(s)
  const out: ContactKind[] = []
  if (URL_RE.test(t)) out.push('url')
  if (EMAIL_RE.test(t)) out.push('email')
  if (PHONE_RE.test(n)) out.push('phone')
  if (TW_ID_RE.test(n)) out.push('tw_id')
  if (SOCIAL_RE.test(t)) out.push('social')
  if (ADDRESS_RE.test(t)) out.push('address')
  return out
}

const AD_KEYWORDS = [
  '補習班招生', '代辦', '代寫', '加賴', '加line', '優惠', '折扣碼', '免費諮詢', '私訊我',
  'promo code', 'discount', 'essay writing service', 'dm me',
].map((k) => k.replace(/\s+/g, ''))

export function hasAdKeyword(s: string): boolean {
  const t = normalizeForScan(s).replace(/\s+/g, '')
  return AD_KEYWORDS.some((k) => t.includes(k))
}
