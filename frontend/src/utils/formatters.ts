export const BASE_CURRENCY = 'USD';

export const formatCurrency = (
  val: number | null | undefined,
  locale: string,
  currencyCode: string = BASE_CURRENCY
): string => {
  if (val === null || val === undefined) return '';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode || BASE_CURRENCY,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(val);
  } catch {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(val);
  }
};

export const formatNumber = (
  val: number | null | undefined,
  locale: string,
  fractionDigits = 2
): string => {
  if (val === null || val === undefined) return '';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(val);
};

export const formatDate = (value: string | Date, locale: string): string => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(y, m - 1, d));
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

export const formatDateTime = (value: string | Date, locale: string): string => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
};

export const formatQty = (
  val: number | null | undefined,
  locale: string,
  maxFractionDigits = 4
): string => {
  if (val === null || val === undefined || Number.isNaN(val)) return '';
  const rounded = Number(val.toFixed(maxFractionDigits));
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(Object.is(rounded, -0) ? 0 : rounded);
};

export const getBusinessTodayYmd = (
  now: Date = new Date(),
  timeZone: string = 'Asia/Taipei'
): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
};

export const getBusinessMonthRange = (
  now: Date = new Date(),
  timeZone: string = 'Asia/Taipei'
): { dateFrom: string; dateTo: string } => {
  const ymd = getBusinessTodayYmd(now, timeZone);
  const [yStr, mStr] = ymd.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    dateFrom: `${yStr}-${mStr}-01`,
    dateTo: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`,
  };
};
