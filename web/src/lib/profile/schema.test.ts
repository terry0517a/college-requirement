import { describe, expect, test } from 'vitest'
import { emptyProfile, parseProfile } from './schema'

const base = () => emptyProfile() as unknown as Record<string, unknown>

describe('parseProfile', () => {
  test('rejects non-objects and wrong version', () => {
    expect(parseProfile('x')).toBeNull()
    expect(parseProfile(null)).toBeNull()
    expect(parseProfile({ ...emptyProfile(), version: 2 })).toBeNull()
  })
  test('round-trips an empty profile', () => {
    const e = emptyProfile()
    expect(parseProfile(e)).toEqual(e)
  })
  test('drops out-of-range grades but keeps the rest', () => {
    const p = parseProfile({ ...base(), grades: { system: 'tw_gsat', gsat: { 國文: 16, 英文: 13, 數學A: 12.5, 自然: -1 }, listening: 'Z' } })!
    expect(p.grades).toEqual({ system: 'tw_gsat', gsat: { 英文: 13 }, listening: null })
  })
  test('keeps valid listening level', () => {
    const p = parseProfile({ ...base(), grades: { system: 'tw_gsat', gsat: {}, listening: 'B' } })!
    expect(p.grades).toEqual({ system: 'tw_gsat', gsat: {}, listening: 'B' })
  })
  test('SAT needs both sections on the 10-point grid', () => {
    const us = (sat: unknown) => parseProfile({ ...base(), grades: { system: 'us', gpa: 3.9, sat, act: 37 } })!.grades
    expect(us({ rw: 700, math: 805 })).toEqual({ system: 'us', gpa: 3.9, sat: null, act: null })
    expect(us({ rw: 700, math: 790 })).toMatchObject({ sat: { rw: 700, math: 790 } })
    expect(us({ rw: 190, math: 790 })).toMatchObject({ sat: null })
  })
  test('GPA and ACT ranges', () => {
    const us = (gpa: unknown, act: unknown) => parseProfile({ ...base(), grades: { system: 'us', gpa, sat: null, act } })!.grades
    expect(us(4.5, 36)).toEqual({ system: 'us', gpa: null, sat: null, act: 36 })
    expect(us(4, 0)).toEqual({ system: 'us', gpa: 4, sat: null, act: null })
    expect(us(0, 1.5)).toEqual({ system: 'us', gpa: 0, sat: null, act: null })
  })
  test('fields: strings only, deduped, capped', () => {
    const p = parseProfile({ ...base(), fields: ['a', 'a', 3, 'b', ...Array.from({ length: 40 }, (_, i) => `f${i}`)] })!
    expect(p.fields.slice(0, 2)).toEqual(['a', 'b'])
    expect(p.fields).toHaveLength(19)
  })
  test('budget must be positive and finite', () => {
    expect(parseProfile({ ...base(), budget: { amount: 0, currency: 'USD' } })!.budget).toBeNull()
    expect(parseProfile({ ...base(), budget: { amount: Infinity, currency: 'USD' } })!.budget).toBeNull()
    expect(parseProfile({ ...base(), budget: { amount: 100, currency: 'EUR' } })!.budget).toBeNull()
    expect(parseProfile({ ...base(), budget: { amount: 100, currency: 'TWD' } })!.budget).toEqual({ amount: 100, currency: 'TWD' })
  })
  test('caps lists and truncates text', () => {
    const many = Array.from({ length: 500 }, () => ({ type: 'club', name: 'x'.repeat(300), summary: '', duration: '' }))
    const p = parseProfile({ ...base(), experiences: many, projects: [{ type: 'bogus', name: 'a', summary: '', year: null }] })!
    expect(p.experiences).toHaveLength(20)
    expect(p.experiences[0].name).toHaveLength(100)
    expect(p.projects).toEqual([])
  })
  test('project year must be 1990-2100 integer', () => {
    const y = (year: unknown) => parseProfile({ ...base(), projects: [{ type: 'research', name: 'a', summary: 's', year }] })!.projects[0].year
    expect(y(2024)).toBe(2024)
    expect(y(1989)).toBeNull()
    expect(y(2024.5)).toBeNull()
  })
  test('usState kept only for US residents', () => {
    expect(parseProfile({ ...base(), residence: { country: 'TW', usState: 'CA' } })!.residence).toEqual({ country: 'TW', usState: null })
    expect(parseProfile({ ...base(), residence: { country: 'US', usState: 'ca' } })!.residence.usState).toBeNull()
    expect(parseProfile({ ...base(), residence: { country: 'US', usState: 'CA' } })!.residence.usState).toBe('CA')
  })
})
