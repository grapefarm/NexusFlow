import React from 'react';
import { MenuItem, Select, Stack } from '@mui/material';
import TranslateIcon from '@mui/icons-material/Translate';
import { useTranslation } from 'react-i18next';

const LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'ja', label: '日本語' },
];

export const LanguageSwitcher: React.FC = () => {
  const { t, i18n } = useTranslation();

  return (
    <Stack direction="row" alignItems="center" spacing={0.5}>
      <TranslateIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
      <Select
        size="small"
        value={i18n.language}
        onChange={(e) => i18n.changeLanguage(e.target.value)}
        aria-label={t('common.language')}
        inputProps={{ 'aria-label': t('common.language') }}
        sx={{
          fontSize: '0.8rem',
          fontWeight: 500,
          '& .MuiSelect-select': { py: 0.35, px: 1 },
        }}
      >
        {LANGUAGE_OPTIONS.map((opt) => (
          <MenuItem key={opt.code} value={opt.code} sx={{ fontSize: '0.85rem' }}>
            {opt.label}
          </MenuItem>
        ))}
      </Select>
    </Stack>
  );
};
