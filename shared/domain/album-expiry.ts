const vietnamDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
export function vietnamDate(date: Date): string {
  return vietnamDay.format(date)
}

export function albumExpiry(date: string): Date | null {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const end = new Date(date + 'T23:59:59.999+07:00')
  return end.getTime() > Date.now() && vietnamDate(end) === date ? end : null
}
