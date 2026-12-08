import { describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { getApiErrorMessage } from '../utils/errorHandling';

describe('getApiErrorMessage', () => {
  it('maps known backend error codes to i18n messages', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.getFixedT('en');

    expect(
      getApiErrorMessage({ response: { data: { code: 'INV_INSUFFICIENT_STOCK' } } }, t)
    ).toBe(t('errors.INV_INSUFFICIENT_STOCK'));

    expect(
      getApiErrorMessage({ response: { data: { code: 'MRP_INVALID_SELECTION' } } }, t)
    ).toBe(t('errors.MRP_INVALID_SELECTION'));

    expect(
      getApiErrorMessage({ response: { data: { code: 'GL_COST_MISSING' } } }, t)
    ).toBe(t('errors.GL_COST_MISSING'));

    expect(
      getApiErrorMessage({ response: { data: { code: 'GL_DUPLICATE_POSTING' } } }, t)
    ).toBe(t('errors.GL_DUPLICATE_POSTING'));

    expect(
      getApiErrorMessage({ response: { data: { code: 'GL_ACCOUNT_NOT_FOUND' } } }, t)
    ).toBe(t('errors.GL_ACCOUNT_NOT_FOUND'));

    expect(
      getApiErrorMessage({ response: { data: { code: 'GL_IMBALANCE' } } }, t)
    ).toBe(t('errors.GL_IMBALANCE'));
  });

  it('falls back to generic errors.UNKNOWN for unknown error codes without message', async () => {
    await i18n.changeLanguage('en');
    const t = i18n.getFixedT('en');

    expect(
      getApiErrorMessage({ response: { data: { code: 'SOME_UNKNOWN_CODE' } } }, t)
    ).toBe(t('errors.UNKNOWN'));

    expect(getApiErrorMessage(new Error('Network down'), t)).toBe(t('errors.NETWORK_ERROR'));
  });
});
