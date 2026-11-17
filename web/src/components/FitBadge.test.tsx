// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import type { FitData } from '@/lib/fit/types'

const prov = { name: '大學甄選入學委員會', url: 'https://www.cac.edu.tw/x', fetchedAt: '2025-10-30T03:00:00.000Z' }
const data: FitData = {
  institutions: [{ id: 1, country: 'TW', nameZh: '台大', nameEn: null, region: null, tuition: null, strengthFields: [], sat: null }],
  programs: [
    {
      id: 101,
      instId: 1,
      nameZh: '資工',
      nameEn: null,
      field: 'cs',
      code: '001',
      tw: { sieve: { year: 2026, steps: [{ label: 'a', subjects: ['英文', '自然'], min: 26 }, { label: 'b', subjects: ['數學A'], min: 15 }], source: prov }, thresholds: null },
    },
  ],
}
const profile = {
  version: 1,
  grades: { system: 'tw_gsat', gsat: { 英文: 13, 自然: 13, 數學A: 15 }, listening: null },
  fields: [],
  budget: null,
  residence: { country: 'TW', usState: null },
  projects: [],
  experiences: [],
  updatedAt: '2026-11-16T00:00:00.000Z',
}

beforeEach(() => {
  vi.resetModules()
  window.localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function mount() {
  const { default: FitBadge } = await import('./FitBadge')
  return render(<FitBadge programId={101} country="TW" labels={zh.fit} />)
}

test('renders nothing without a profile', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))))
  const { container } = await mount()
  await new Promise((r) => setTimeout(r, 20))
  expect(container.innerHTML).toBe('')
})

test('shows the tier badge for a stored profile', async () => {
  window.localStorage.setItem('profile:v1', JSON.stringify(profile))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))))
  const { container } = await mount()
  await waitFor(() => expect(container.querySelector('[data-tier="match"]')).not.toBeNull())
  expect(screen.getByText('適中')).toBeTruthy()
})

test('renders nothing when the fetch fails', async () => {
  window.localStorage.setItem('profile:v1', JSON.stringify(profile))
  vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
  const { container } = await mount()
  await new Promise((r) => setTimeout(r, 20))
  expect(container.innerHTML).toBe('')
})

test('non-detail badge shows the source and year of the data used', async () => {
  window.localStorage.setItem('profile:v1', JSON.stringify(profile))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(data))))
  const { container } = await mount()
  await waitFor(() => expect(container.querySelector('[data-tier="match"]')).not.toBeNull())
  expect(container.textContent).toContain('大學甄選入學委員會')
  // fetchedAt is 2025, so the 2026 below can only come from the labelled data year.
  expect(container.textContent).toContain('2026 年資料')
})

test('US badge shows the labelled data years list', async () => {
  const us: FitData = {
    institutions: [
      { id: 2, country: 'US', nameZh: null, nameEn: 'Stanford', region: 'CA', tuition: null, strengthFields: [], sat: { p25: 1500, p75: 1570, years: [2024, 2023], source: prov } },
    ],
    programs: [{ id: 1001, instId: 2, nameZh: null, nameEn: null, field: null, code: 'all', tw: null }],
  }
  window.localStorage.setItem(
    'profile:v1',
    JSON.stringify({ ...profile, grades: { system: 'us', gpa: null, sat: { rw: 750, math: 800 }, act: null } }),
  )
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(us))))
  const { default: FitBadge } = await import('./FitBadge')
  const { container } = render(<FitBadge programId={1001} country="US" labels={zh.fit} />)
  await waitFor(() => expect(container.querySelector('[data-tier="match"]')).not.toBeNull())
  expect(container.textContent).toContain('2024、2023 年資料')
})
