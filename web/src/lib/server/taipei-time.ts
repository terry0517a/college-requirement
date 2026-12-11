// "A day" and "a month" are always Asia/Taipei.
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function taipeiDay(d: Date): string {
  return fmt.format(d)
}

export function taipeiMonth(d: Date): string {
  return taipeiDay(d).slice(0, 7)
}

export function addDays(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
