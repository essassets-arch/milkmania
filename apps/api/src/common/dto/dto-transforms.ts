export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const parseOptionalCoordinate = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) {
    return value;
  }
  if (typeof value === 'boolean') {
    return Number.NaN;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return Number.NaN;
    }
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : Number.NaN;
  }
  return value;
};

export const parseStrictPositiveInt = ({ value }: { value: unknown }) => {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : Number.NaN;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) {
      return Number.NaN;
    }
    const num = Number(trimmed);
    return Number.isSafeInteger(num) ? num : Number.NaN;
  }
  return Number.NaN;
};

export const parseOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return value;
};
