const SENSITIVE_KEY_RE =
  /password|passwordhash|token|secret|authorization|cookie|csrf|privatekey|apikey/i;

export function redactObject<T>(input: T, depth = 0): T {
  if (depth > 10 || input === null || input === undefined) {
    return input;
  }
  if (typeof input !== 'object') {
    return input;
  }
  if (input instanceof Date) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactObject(item, depth + 1)) as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactObject(value, depth + 1);
    }
  }
  return out as T;
}
