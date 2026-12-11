import { pageTypeOf } from './page-type'

test.each([
  ['/zh', 'home'],
  ['/en/explore', 'explore'],
  ['/zh/schools/12', 'school'],
  ['/zh/programs/101', 'program'],
  ['/zh/cases', 'cases'],
  ['/zh/cases/5', 'cases'],
  ['/zh/cases/new', 'case_new'],
  ['/zh/cases/manage/abc', 'cases'],
  ['/zh/whatever', 'other'],
  ['/admin', null],
  ['/admin/usage', null],
  ['/api/visit', null],
  ['/', null],
])('%s → %s', (p, expected) => expect(pageTypeOf(p)).toBe(expected))

test.each([
  ['/zh/cases/manage/' + 'a'.repeat(64), '/zh/cases/manage'],
  ['/en/cases/manage/abc/', '/en/cases/manage'],
  ['/zh/cases/manage', '/zh/cases/manage'],
  ['/zh/cases/5', '/zh/cases/5'],
  ['/zh/schools/1', '/zh/schools/1'],
])('beaconPath(%s) = %s (no manage token leaves the page)', async (path, expected) => {
  const { beaconPath } = await import('./page-type')
  expect(beaconPath(path)).toBe(expected)
  expect(pageTypeOf(beaconPath(path))).toBe(pageTypeOf(path))
})
