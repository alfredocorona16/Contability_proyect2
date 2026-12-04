// src/modules/clientCalls/phoneUtils.ts
export function normalizePhone10(rawPhone: string): string {
  const digitsOnly = rawPhone.replace(/\D/g, '');
  return digitsOnly.slice(-10); // Toma siempre los últimos 10 dígitos
}
//nuevo xd