import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { getApiErrorMessage } from '../utils/errorHandling';

const SampleTranslatedView = () => {
  const { t } = useTranslation();
  return (
    <div>
      <h1 data-testid="login-subtitle">{t('login.subtitle')}</h1>
      <button type="button">{t('bom.explodeBom')}</button>
      <p data-testid="gl-error">
        {getApiErrorMessage({ response: { data: { code: 'GL_COST_MISSING' } } }, t)}
      </p>
    </div>
  );
};

describe('i18n language switching', () => {
  it('updates representative UI strings and error messages across en, zh-TW, and ja', async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <SampleTranslatedView />
      </I18nextProvider>
    );

    await act(async () => {
      await i18n.changeLanguage('en');
    });
    expect(screen.getByTestId('login-subtitle')).toHaveTextContent('Operations & Manufacturing Portal');
    expect(screen.getByRole('button', { name: 'Explode BOM' })).toBeInTheDocument();
    expect(screen.getByTestId('gl-error')).toHaveTextContent(
      'Standard cost is missing or zero for one or more items; posting rolled back.'
    );

    await act(async () => {
      await i18n.changeLanguage('zh-TW');
    });
    expect(screen.getByTestId('login-subtitle')).toHaveTextContent('企業營運與智慧製造中台');
    expect(screen.getByRole('button', { name: '展開 BOM' })).toBeInTheDocument();
    expect(screen.getByTestId('gl-error')).toHaveTextContent(
      '部分料件缺少標準成本或成本為零，已整筆回滾。'
    );

    await act(async () => {
      await i18n.changeLanguage('ja');
    });
    expect(screen.getByTestId('login-subtitle')).toHaveTextContent('企業業務・スマート製造ポータル');
    expect(screen.getByRole('button', { name: 'BOM展開' })).toBeInTheDocument();
    expect(screen.getByTestId('gl-error')).toHaveTextContent(
      '標準原価が未設定または0の品目があるため、転記をロールバックしました。'
    );
  });
});
