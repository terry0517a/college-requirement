// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import type { FitData } from '@/lib/fit/types'

const prov = { name: 's', url: 'https://example.test/x', fetchedAt: '2025-10-30T03:00:00.000Z' }
const prog = (id: number, subjects: string[], min: number) => ({
  id, instId: 1, nameZh: `系${id}`, nameEn: null, field: null, code: String(id),
  tw: { sieve: { year: 2026, steps: [{ label: 'x', subjects, min }], source: prov }, thresholds: null },
})
const inst = { id: 1, country: 'TW' as const, nameZh: '台大', nameEn: null, region: null, tuition: null, strengthFields: [], sat: null }
const profile = {
  version: 1,
  grades: { system: 'tw_gsat', gsat: { 英文: 15 }, listening: null },
  fields: [], budget: null, residence: { country: 'TW', usState: null }, projects: [], experiences: [],
  updatedAt: '2026-11-16T00:00:00.000Z',
}

beforeEach(() => {
  vi.resetModules()
  window.localStorage.clear()
  window.localStorage.setItem('profile:v1', JSON.stringify(profile))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function mount(data: FitData) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))))
  const { default: FitSummary } = await import('./FitSummary')
  return render(<FitSummary instId={1} country="TW" labels={zh.fit} />)
}

test('summary counts reach/match/safety but never 資料不足', async () => {
  const { container } = await mount({
    institutions: [inst],
    programs: [prog(1, ['英文'], 15), prog(2, ['英文'], 5), prog(3, ['數學A'], 5)], // match, safety, insufficient
  })
  await waitFor(() => expect(container.querySelector('[data-testid="fit-summary"]')).not.toBeNull())
  expect(container.textContent).toContain('適中 1')
  expect(container.textContent).toContain('保底 1')
  expect(container.textContent).not.toContain('資料不足')
})

test('renders nothing when every program is 資料不足', async () => {
  const { container } = await mount({ institutions: [inst], programs: [prog(3, ['數學A'], 5), prog(4, [], 5)] })
  await new Promise((r) => setTimeout(r, 30))
  expect(container.innerHTML).toBe('')
})
