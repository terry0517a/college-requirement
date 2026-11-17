// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import zh from '@/i18n/zh.json'
import ProfileForm from './ProfileForm'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const fields = [
  { code: 'cs', name: '資訊' },
  { code: 'bio', name: '生命科學' },
]
const ui = () => <ProfileForm locale="zh" fields={fields} t={zh.profile} />

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  push.mockReset()
})

test('saving stores gsat grades and fields, then navigates to results', async () => {
  render(ui())
  fireEvent.change(screen.getByLabelText('英文'), { target: { value: '15' } })
  fireEvent.change(screen.getByLabelText('數學A'), { target: { value: '15' } })
  fireEvent.click(screen.getByLabelText('資訊'))
  fireEvent.click(screen.getByRole('button', { name: '儲存並看結果' }))
  const stored = JSON.parse(window.localStorage.getItem('profile:v1')!)
  expect(stored.grades.gsat).toEqual({ 英文: 15, 數學A: 15 })
  expect(stored.fields).toEqual(['cs'])
  expect(push).toHaveBeenCalledWith('/zh/results')
})

test('shows a previously stored profile', async () => {
  window.localStorage.setItem(
    'profile:v1',
    JSON.stringify({
      version: 1,
      grades: { system: 'tw_gsat', gsat: { 國文: 12 }, listening: 'A' },
      fields: ['bio'],
      budget: null,
      residence: { country: 'TW', usState: null },
      projects: [],
      experiences: [],
      updatedAt: '2026-11-01T00:00:00.000Z',
    }),
  )
  render(ui())
  await waitFor(() => expect((screen.getByLabelText('國文') as HTMLSelectElement).value).toBe('12'))
  expect((screen.getByLabelText('生命科學') as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('資訊') as HTMLInputElement).checked).toBe(false)
})

test('clear removes the stored profile after confirm', async () => {
  window.localStorage.setItem('profile:v1', JSON.stringify({ version: 1, fields: ['cs'] }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(ui())
  fireEvent.click(screen.getByRole('button', { name: '清除檔案' }))
  expect(window.localStorage.getItem('profile:v1')).toBeNull()
})

test('shows the privacy note', () => {
  render(ui())
  expect(screen.getByText('檔案只存在這台裝置的瀏覽器，不會上傳。')).toBeTruthy()
})

test('does not overwrite storage or navigate when the profile cannot be parsed', async () => {
  const schema = await import('@/lib/profile/schema')
  window.localStorage.setItem('profile:v1', 'KEEP')
  const spy = vi.spyOn(schema, 'parseProfile').mockReturnValueOnce(null)
  render(ui())
  fireEvent.click(screen.getByRole('button', { name: '儲存並看結果' }))
  expect(window.localStorage.getItem('profile:v1')).toBe('KEEP')
  expect(push).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toBe(zh.profile.saveError)
  spy.mockRestore()
})
