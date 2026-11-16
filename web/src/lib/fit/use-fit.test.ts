// @vitest-environment jsdom
const empty = { institutions: [], programs: [] }

beforeEach(() => {
  vi.resetModules()
})

test('loadFitData caches the promise per country', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(empty), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  const { loadFitData: load } = await import('./use-fit')
  await load('TW')
  await load('TW')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(String((fetchMock.mock.calls as unknown[][])[0][0])).toBe('/api/fit-data?region=tw')
  await load('US')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('a failed load rejects and is retried on the next call', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('x', { status: 500 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(empty), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  const { loadFitData: load } = await import('./use-fit')
  await expect(load('TW')).rejects.toThrow()
  await expect(load('TW')).resolves.toEqual(empty)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
