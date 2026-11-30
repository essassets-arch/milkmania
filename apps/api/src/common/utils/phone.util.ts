export function normalizePhone(rawPhone: string): string {
  const cleaned = rawPhone.replace(/[\s()-]/g, '').trim();
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[1-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^0[1-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  if (/^91[1-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export function normalizeIdentifier(identifier: string): {
  type: 'email' | 'phone';
  value: string;
} {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) {
    return { type: 'email', value: trimmed.toLowerCase() };
  }
  return { type: 'phone', value: normalizePhone(trimmed) };
}
