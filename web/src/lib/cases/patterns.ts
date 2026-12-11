export type ContactKind = 'url' | 'email' | 'phone' | 'tw_id' | 'social' | 'address'

const DASHES = /[‐-―−]/g
const INVISIBLE = /[­​-‏⁠﻿]/g
const CN_DIGITS: Record<string, string> = {
  零: '0', 〇: '0', 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9',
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

// Digit-run text for phone / ID scans. Two variants, because merging across
// whitespace lets a neighbouring number hide a contact number, while keeping
// whitespace misses "0912 345 678":
//  tight: whitespace kept, other separators removed between digits (guards apply)
//  loose: whitespace removed too but dots kept (so "0.5 0.25 0.125" never merges); no guards
function digitVariants(s: string): { tight: string; loose: string } {
  const base = fold(s)
    .replace(/[零〇一二三四五六七八九]/g, (c) => CN_DIGITS[c])
    .replace(/[()[\]]/g, '')
  return {
    tight: base.replace(/(?<=\d)[\-_/,、・•.]+(?=\d)/g, ''),
    loose: base.replace(/(?<=\d)[\s\-_/,、・•]+(?=\d)/g, ''),
  }
}

function deobfuscate(t: string): string {
  return t
    .replace(/\s*[[(]\s*(?:dot|\.)\s*[\])]\s*/g, '.')
    .replace(new RegExp(`\\s+dot\\s+(?=(?:${TLDS})(?![a-z0-9]))`, 'g'), '.')
    .replace(/\s*[[(]\s*at\s*[\])]\s*/g, '@')
}

const URL_RE = new RegExp(
  `https?:\\/\\/|www\\.|(?<![@a-z0-9._-])[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${TLDS})(?![a-z0-9])`,
)
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/
const PHONE_TIGHT = /(?<![0-9])(?:\+?886|0)\d{8,9}(?![0-9])|(?<![0-9])\+?8860?\d{9}(?![0-9])/
const PHONE_LOOSE = /(?:\+?8860?\d{9}|0\d{8,9})/
const TW_ID_TIGHT = /(?<![a-z0-9])[a-z][12]\d{8}(?![0-9])/
const TW_ID_LOOSE = /(?<![a-z0-9])[a-z][12]\d{8}/
const SOCIAL_RE =
  /(?<![a-z])(?:ig|instagram|line|fb|facebook|telegram|tg|wechat|whatsapp|discord|threads)(?:\s*id)?\s*[:：]\s*\S|微信\s*[:：]?\s*[a-z0-9_-]{3,}|(?<![a-z0-9._])@[a-z0-9._]{3,}/
const ADDRESS_RE = /[路街]\s*\d+\s*(?:號|巷|弄)|\d+\s*[巷弄]\s*\d*\s*[弄號]|段\s*\d+\s*號/

export function findContacts(s: string): ContactKind[] {
  const t = deobfuscate(fold(s))
  const { tight, loose } = digitVariants(s)
  const out: ContactKind[] = []
  if (URL_RE.test(t)) out.push('url')
  if (EMAIL_RE.test(t)) out.push('email')
  if (PHONE_TIGHT.test(tight) || PHONE_LOOSE.test(loose)) out.push('phone')
  if (TW_ID_TIGHT.test(tight) || TW_ID_LOOSE.test(loose)) out.push('tw_id')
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
