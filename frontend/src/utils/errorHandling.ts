import type { TFunction } from 'i18next';

export const getApiErrorMessage = (
  err: unknown,
  t: TFunction,
  fallbackKey = 'errors.UNKNOWN'
): string => {
  const axiosErr = err as {
    response?: { status?: number; data?: { code?: string; message?: string } | string };
  };
  const rawData = axiosErr?.response?.data;
  const data = rawData && typeof rawData === 'object' ? rawData : undefined;

  if (data?.code) {
    const translated = t(`errors.${data.code}`, { defaultValue: '' });
    if (translated) return translated;
  }
  if (data?.message) {
    return data.message;
  }

  const status = axiosErr?.response?.status;
  if (
    !axiosErr?.response ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    (status === 500 && !data)
  ) {
    return t('errors.NETWORK_ERROR');
  }

  return t(fallbackKey);
};
