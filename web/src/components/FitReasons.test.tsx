import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'
import { reasonText } from './FitReasons'

test('budget reasons format money per locale', () => {
  const r = { key: 'withinBudget' as const, params: { tuition: 68544, budget: 100000, year: 2024, basis: 'out_of_state' } }
  expect(reasonText(r, zh.fit, 'zh')).toContain('US$68,544')
  expect(reasonText(r, zh.fit, 'zh')).toContain('US$100,000')
  expect(reasonText(r, en.fit, 'en')).toContain('$68,544')
})

test('listening letter grades never say 級分', () => {
  const r = { key: 'belowListening' as const, params: { subject: '英聽', label: 'A', score: 'B', year: 2026 } }
  expect(reasonText(r, zh.fit)).toBe('英聽 B 級，未達檢定 A 級')
  expect(reasonText(r, zh.fit)).not.toContain('級分')
})
