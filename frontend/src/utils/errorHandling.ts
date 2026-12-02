import type { TFunction } from 'i18next';

export const getApiErrorMessage = (
  err: unknown,
  t: TFunction,
  fallbackKey = 'errors.UNKNOWN'
): string => {
  const data = (err as { response?: { data?: { code?: string; message?: string } } })?.response?.data;
  if (data?.code) {
    const translated = t(`errors.${data.code}`, { defaultValue: '' });
    if (translated) return translated;
  }
  if (data?.message) {
    return data.message;
  }
  return t(fallbackKey);
};
