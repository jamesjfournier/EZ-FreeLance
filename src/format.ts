export function formatMoney(amount: number, currency: string): string {
  const value = Number.isFinite(amount) ? amount : 0
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  } catch {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }
}

export function formatMoneyFromCents(cents: number, currency: string): string {
  return formatMoney(cents / 100, currency)
}

export function formatVariance(hours: number): string {
  const rounded = Math.round((Number.isFinite(hours) ? hours : 0) * 100) / 100
  if (rounded === 0) return '0 hrs'
  const sign = rounded > 0 ? '+' : '−'
  return `${sign}${formatHours(Math.abs(rounded))} hrs`
}

export function formatHours(hours: number): string {
  const rounded = Math.round((Number.isFinite(hours) ? hours : 0) * 100) / 100
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(rounded)
}

export function formatPlainNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  return String(Math.round(value * 100) / 100)
}

export function formatEdited(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

export function currencySymbol(currency: string): string {
  try {
    const part = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((piece) => piece.type === 'currency')
    return part?.value ?? '$'
  } catch {
    return '$'
  }
}
