import { readCaseInput } from './form-input'

const fd = (entries: [string, string | Blob][]) => {
  const f = new FormData()
  for (const [k, v] of entries) f.append(k, v)
  return f
}

test('builds CaseInput from known fields only; missing fields become empty strings', () => {
  const r = readCaseInput(
    fd([
      ['institutionId', '1'],
      ['programId', '101'],
      ['applyYear', '115'],
      ['channel', 'tw_apply'],
      ['result', 'admitted'],
      ['story', '心得'],
      ['startedAt', '123'],
      ['scores.gsat.國文', '13'],
      ['scores.sat', ''],
      ['scores.evil', '1'],
      ['$ACTION_ID_x', 'y'],
    ]),
  )
  expect(r).toEqual({
    input: {
      institutionId: '1',
      programId: '101',
      majorText: '',
      applyYear: '115',
      channel: 'tw_apply',
      result: 'admitted',
      projectsText: '',
      experiencesText: '',
      story: '心得',
      website: '',
      startedAt: '123',
      scores: { 'gsat.國文': '13' },
    },
  })
})

test('a file in place of a text field is treated as empty', () => {
  const r = readCaseInput(fd([['story', new Blob(['x'])]]))
  expect('input' in r && r.input.story).toBe('')
})

test('absurdly long values are refused as format errors before moderation', () => {
  const r = readCaseInput(fd([['story', 'x'.repeat(10_001)], ['scores.gpa', '9'.repeat(20_000)], ['majorText', 'ok']]))
  expect(r).toEqual({
    errors: [
      { field: 'story', reason: 'format', code: 'tooLong' },
      { field: 'gpa', reason: 'format', code: 'tooLong' },
    ],
  })
  const ok = readCaseInput(fd([['story', 'x'.repeat(10_000)]]))
  expect('input' in ok).toBe(true)
})
