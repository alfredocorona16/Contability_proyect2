export function normalizePhone10(raw: string): string {
  return (raw || '').replace(/\D/g, '').slice(-10)
}

export function formatPhone10(raw: string): string {
  const digits = normalizePhone10(raw)
  if (digits.length !== 10) return digits
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
}