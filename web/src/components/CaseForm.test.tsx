// @vitest-environment jsdom
import { Activity } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import en from '@/i18n/en.json'
import type { CaseFormState } from '@/app/[locale]/cases/actions'
import CaseForm from './CaseForm'

const submit = vi.fn<(prev: CaseFormState, fd: FormData) => Promise<CaseFormState>>()
vi.mock('@/app/[locale]/cases/actions', () => ({
  submitCaseAction: (prev: CaseFormState, fd: FormData) => submit(prev, fd),
}))

const TARGETS = [
  {
    institutionId: 1,
    country: 'TW',
    nameZh: '國立臺灣大學',
    nameEn: 'National Taiwan University',
    programs: [
      { id: 101, nameZh: '資訊工程學系', nameEn: null },
      { id: 102, nameZh: '醫學系', nameEn: null },
    ],
  },
  { institutionId: 10, country: 'US', nameZh: null, nameEn: 'Stanford University', programs: [] },
]

const fetchMock = vi.fn(async (url: string) => {
  const u = new URL(url, 'http://localhost')
  const id = u.searchParams.get('id')
  const q = (u.searchParams.get('q') ?? '').toLowerCase()
  const body = id
    ? TARGETS.filter((t) => String(t.institutionId) === id)
    : TARGETS.filter((t) => `${t.nameZh ?? ''} ${t.nameEn ?? ''}`.toLowerCase().includes(q))
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
})

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  submit.mockReset()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  window.localStorage.clear()
})

const ui = () => <CaseForm locale="zh" t={zh.caseForm} c={zh.cases} />

async function pickSchool(query: string, name: string) {
  fireEvent.change(screen.getByLabelText('學校'), { target: { value: query } })
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(name) }))
}

test('Taiwan school with programs shows a program select; US school shows a major text box and SAT fields', async () => {
  render(ui())
  await pickSchool('臺灣大學', '國立臺灣大學')
  const program = screen.getByLabelText('校系') as HTMLSelectElement
  expect(program.tagName).toBe('SELECT')
  expect([...program.options].map((o) => o.textContent)).toEqual(['請選擇校系', '資訊工程學系', '醫學系'])
  expect(screen.queryByLabelText('主修（選填）')).toBeNull()
  expect(screen.getByLabelText('國文')).toBeTruthy()
  expect(screen.queryByLabelText('SAT')).toBeNull()
  const twChannels = [...(screen.getByLabelText('申請管道') as HTMLSelectElement).options].map((o) => o.value)
  expect(twChannels).toEqual(['', 'tw_apply', 'tw_star', 'tw_exam', 'tw_other'])

  await pickSchool('Stanford', 'Stanford University')
  expect(screen.queryByLabelText('校系')).toBeNull()
  expect((screen.getByLabelText('主修（選填）') as HTMLInputElement).tagName).toBe('INPUT')
  expect(screen.getByLabelText('SAT')).toBeTruthy()
  expect(screen.getByLabelText('ACT')).toBeTruthy()
  expect(screen.getByLabelText('GPA')).toBeTruthy()
  expect(screen.queryByLabelText('國文')).toBeNull()
  const usChannels = [...(screen.getByLabelText('申請管道') as HTMLSelectElement).options].map((o) => o.value)
  expect(usChannels).toEqual(['', 'us_ed', 'us_ea', 'us_rd', 'us_rolling', 'us_transfer', 'us_other'])
  expect((screen.getByRole('combobox', { name: '學校' }) as HTMLInputElement).value).toBe('Stanford University')
})

test('the school list can be used with the keyboard', async () => {
  render(ui())
  const box = screen.getByLabelText('學校')
  fireEvent.change(box, { target: { value: 'university' } })
  await screen.findByRole('option', { name: /Stanford University/ })
  fireEvent.keyDown(box, { key: 'ArrowDown' })
  fireEvent.keyDown(box, { key: 'ArrowDown' })
  expect(screen.getByRole('option', { name: /Stanford University/ }).getAttribute('aria-selected')).toBe('true')
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(screen.getByLabelText('SAT')).toBeTruthy()
})

test('AST fields appear only for 分發入學; rank percentile only for 繁星推薦', async () => {
  render(ui())
  await pickSchool('臺灣大學', '國立臺灣大學')
  const channel = screen.getByLabelText('申請管道')
  fireEvent.change(channel, { target: { value: 'tw_apply' } })
  expect(screen.queryByLabelText('在校成績百分比')).toBeNull()
  expect(screen.queryByLabelText('物理')).toBeNull()

  fireEvent.change(channel, { target: { value: 'tw_star' } })
  expect(screen.getByLabelText('在校成績百分比')).toBeTruthy()
  expect(screen.queryByLabelText('物理')).toBeNull()

  fireEvent.change(channel, { target: { value: 'tw_exam' } })
  expect(screen.queryByLabelText('在校成績百分比')).toBeNull()
  for (const s of ['數甲', '物理', '化學', '生物', '歷史', '地理', '公民']) expect(screen.getByLabelText(s)).toBeTruthy()
})

test('errors from the action are shown under their fields and the typed text is kept', async () => {
  submit.mockResolvedValue({
    status: 'error',
    errors: [
      { field: 'story', reason: 'contact', code: 'contact_phone' },
      { field: 'gsat.國文', reason: 'format', code: 'scoreInvalid' },
    ],
  })
  render(ui())
  await pickSchool('臺灣大學', '國立臺灣大學')
  fireEvent.change(screen.getByLabelText('校系'), { target: { value: '101' } })
  fireEvent.change(screen.getByLabelText('申請年份'), { target: { value: '115' } })
  fireEvent.change(screen.getByLabelText('申請管道'), { target: { value: 'tw_apply' } })
  fireEvent.change(screen.getByLabelText('結果'), { target: { value: 'admitted' } })
  fireEvent.change(screen.getByLabelText('國文'), { target: { value: '16' } })
  fireEvent.change(screen.getByLabelText('心得'), { target: { value: '請打 0912345678' } })
  fireEvent.click(screen.getByRole('button', { name: '送出' }))

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain(zh.caseForm.errors.contact_phone)
  expect(alert.textContent).toContain(zh.caseForm.errors.scoreInvalid)

  const story = screen.getByLabelText('心得') as HTMLTextAreaElement
  const storyErr = document.getElementById(story.getAttribute('aria-describedby')!.split(' ').find((id) => id.startsWith('err-'))!)
  expect(storyErr?.textContent).toBe(zh.caseForm.errors.contact_phone)
  expect(story.getAttribute('aria-invalid')).toBe('true')
  const chinese = screen.getByLabelText('國文') as HTMLInputElement
  expect(document.getElementById(chinese.getAttribute('aria-describedby')!)?.textContent).toBe(zh.caseForm.errors.scoreInvalid)

  expect(story.value).toBe('請打 0912345678')
  expect(chinese.value).toBe('16')
  expect((screen.getByLabelText('校系') as HTMLSelectElement).value).toBe('101')
  expect((screen.getByLabelText('申請年份') as HTMLSelectElement).value).toBe('115')
  expect((screen.getByLabelText('結果') as HTMLSelectElement).value).toBe('admitted')
  expect((screen.getByRole('combobox', { name: '學校' }) as HTMLInputElement).value).toBe('國立臺灣大學')

  const fd = submit.mock.calls[0][1]
  expect(fd.get('institutionId')).toBe('1')
  expect(fd.get('programId')).toBe('101')
  expect(fd.get('scores.gsat.國文')).toBe('16')
  expect(fd.get('story')).toBe('請打 0912345678')
  expect(Number(fd.get('startedAt'))).toBeGreaterThan(0)
})

test('a successful submission shows the case link and the one-time manage link', async () => {
  const token = 'f'.repeat(64)
  submit.mockResolvedValue({ status: 'done', id: 9200, token })
  render(ui())
  await pickSchool('臺灣大學', '國立臺灣大學')
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  const manage = (await screen.findByTestId('manage-link')) as HTMLInputElement
  expect(manage.value).toBe(`${window.location.origin}/zh/cases/manage/${token}`)
  expect(screen.getByRole('link', { name: '查看案例' }).getAttribute('href')).toBe('/zh/cases/9200')
  expect(screen.getByText(zh.caseForm.done.once)).toBeTruthy()
  expect(screen.getByRole('button', { name: '複製' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: '送出' })).toBeNull()
})

test('a dropped submission shows only a thank-you, without links', async () => {
  submit.mockResolvedValue({ status: 'done', id: null, token: null })
  render(ui())
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  expect(await screen.findByText(zh.caseForm.done.thanks)).toBeTruthy()
  expect(screen.queryByTestId('manage-link')).toBeNull()
  expect(screen.queryByRole('link', { name: '查看案例' })).toBeNull()
})

test('unavailable is reported at the top of the form', async () => {
  submit.mockResolvedValue({ status: 'unavailable' })
  render(ui())
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  expect((await screen.findByRole('alert')).textContent).toContain(zh.caseForm.unavailable)
})

test('"use my scores" appears only when the stored profile matches the school country', async () => {
  window.localStorage.setItem(
    'profile:v1',
    JSON.stringify({
      version: 1,
      grades: { system: 'tw_gsat', gsat: { 國文: 12, 英文: 14 }, listening: null },
      fields: [],
      budget: null,
      residence: { country: 'TW', usState: null },
      projects: [],
      experiences: [],
      updatedAt: '2026-11-01T00:00:00.000Z',
    }),
  )
  render(ui())
  await pickSchool('Stanford', 'Stanford University')
  expect(screen.queryByRole('button', { name: '帶入我的成績' })).toBeNull()
  await pickSchool('臺灣大學', '國立臺灣大學')
  fireEvent.click(screen.getByRole('button', { name: '帶入我的成績' }))
  expect((screen.getByLabelText('國文') as HTMLInputElement).value).toBe('12')
  expect((screen.getByLabelText('英文') as HTMLInputElement).value).toBe('14')
})

test('?school= prefills the school', async () => {
  window.history.replaceState(null, '', '/zh/cases/new?school=10')
  try {
    render(ui())
    await waitFor(() =>
      expect((screen.getByRole('combobox', { name: '學校' }) as HTMLInputElement).value).toBe('Stanford University'),
    )
    expect(screen.getByLabelText('SAT')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/case-targets?id=10')
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

test('the honeypot is not reachable by keyboard or screen reader', () => {
  const { container } = render(ui())
  const trap = container.querySelector('input[name="website"]') as HTMLInputElement
  expect(trap).not.toBeNull()
  expect(trap.tabIndex).toBe(-1)
  expect(trap.getAttribute('autocomplete')).toBe('off')
  expect(trap.closest('[aria-hidden="true"]')).not.toBeNull()
  expect(screen.queryByRole('textbox', { name: /website/i })).toBeNull()
})

test('the success screen and its token are dropped when the page is hidden (Back shows an empty form)', async () => {
  const token = 'e'.repeat(64)
  submit.mockResolvedValue({ status: 'done', id: 9300, token })
  const page = (mode: 'visible' | 'hidden') => (
    <Activity mode={mode}>
      <CaseForm locale="zh" t={zh.caseForm} c={zh.cases} />
    </Activity>
  )
  const { container, rerender } = render(page('visible'))
  fireEvent.change(screen.getByLabelText('心得'), { target: { value: '已送出的心得' } })
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  expect((await screen.findByTestId('manage-link')) as HTMLInputElement).toBeTruthy()

  await act(async () => rerender(page('hidden')))
  // Not even in the hidden DOM.
  await waitFor(() => expect(container.innerHTML).not.toContain(token))

  await act(async () => rerender(page('visible')))
  expect(screen.queryByTestId('manage-link')).toBeNull()
  expect(screen.getByRole('button', { name: '送出' })).toBeTruthy()
  expect((screen.getByLabelText('心得') as HTMLTextAreaElement).value).toBe('')
})

test('Enter in the school box never submits the form', async () => {
  render(ui())
  const box = screen.getByLabelText('學校')
  fireEvent.change(box, { target: { value: '臺灣大學' } })
  await screen.findByRole('option', { name: /國立臺灣大學/ })
  const notCancelled = fireEvent.keyDown(box, { key: 'Enter' })
  expect(notCancelled).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  fireEvent.keyDown(box, { key: 'Escape' })
  expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false)
})

test('keys pressed while an input method is composing are left to the input method', async () => {
  render(ui())
  const box = screen.getByLabelText('學校')
  fireEvent.change(box, { target: { value: '臺灣大學' } })
  await screen.findByRole('option', { name: /國立臺灣大學/ })
  // Enter / arrows confirm or move the IME candidate; the school list must not react.
  expect(fireEvent.keyDown(box, { key: 'ArrowDown', isComposing: true })).toBe(true)
  expect(fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 })).toBe(true)
  expect(fireEvent.keyDown(box, { key: 'Enter', isComposing: true })).toBe(true)
  expect(screen.getByRole('listbox')).toBeTruthy()
  const option = screen.getByRole('option', { name: /國立臺灣大學/ })
  expect(option.getAttribute('aria-selected')).toBe('false')
  // After composition ends the keys work again.
  fireEvent.keyDown(box, { key: 'ArrowDown' })
  expect(option.getAttribute('aria-selected')).toBe('true')
})

test('the form posts (never GET) and the summary uses the dictionary separator', async () => {
  submit.mockResolvedValue({ status: 'error', errors: [{ field: 'story', reason: 'contact', code: 'contact_phone' }] })
  const { container } = render(<CaseForm locale="en" t={en.caseForm} c={en.cases} />)
  expect(container.querySelector('form')?.getAttribute('method')).toBe('post')
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  expect((await screen.findByRole('alert')).textContent).toContain(`Story: ${en.caseForm.errors.contact_phone}`)
})
