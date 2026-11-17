// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { emptyProfile } from './schema'
import { clearProfile, readProfile, snapshotProfile, subscribeProfile, writeProfile } from './store'

beforeEach(() => window.localStorage.clear())

describe('profile store', () => {
  test('write then read returns same content with updated updatedAt', () => {
    const p = { ...emptyProfile(), fields: ['cs'], updatedAt: '2000-01-01T00:00:00.000Z' }
    writeProfile(p)
    const r = readProfile()!
    expect(r.fields).toEqual(['cs'])
    expect(r.updatedAt).not.toBe(p.updatedAt)
    expect(r).toEqual(parseJson(snapshotProfile()))
  })
  test('corrupt JSON reads as null', () => {
    window.localStorage.setItem('profile:v1', '{bad')
    expect(readProfile()).toBeNull()
  })
  test('nothing stored reads as null', () => {
    expect(readProfile()).toBeNull()
  })
  test('writeProfile notifies subscribers; unsubscribe stops it', () => {
    const cb = vi.fn()
    const off = subscribeProfile(cb)
    writeProfile(emptyProfile())
    expect(cb).toHaveBeenCalledTimes(1)
    off()
    writeProfile(emptyProfile())
    expect(cb).toHaveBeenCalledTimes(1)
  })
  test('clearProfile empties the snapshot and notifies', () => {
    const cb = vi.fn()
    subscribeProfile(cb)
    writeProfile(emptyProfile())
    clearProfile()
    expect(snapshotProfile()).toBe('')
    expect(readProfile()).toBeNull()
    expect(cb).toHaveBeenCalledTimes(2)
  })
})

function parseJson(s: string): unknown {
  return JSON.parse(s)
}
