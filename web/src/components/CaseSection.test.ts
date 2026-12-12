import { vi } from 'vitest'

vi.mock('@/lib/data', () => ({ recentCasesCached: vi.fn() }))
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }))

import zh from '@/i18n/zh.json'
import { recentCasesCached } from '@/lib/data'
import { RecentCases } from './CaseSection'

test('renders nothing, without throwing, when the query rejects; logs only the error name', async () => {
  vi.mocked(recentCasesCached).mockRejectedValue(new TypeError('secret detail'))
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const out = await RecentCases({ institutionId: 1, programId: null, locale: 'zh', dict: zh as never })
  expect(out).toBeNull()
  expect(spy).toHaveBeenCalledExactlyOnceWith('cases: section failed', 'TypeError')
  spy.mockRestore()
})
