import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import HubIcon from '@mui/icons-material/Hub';
import LoginIcon from '@mui/icons-material/Login';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

const DEMO_ACCOUNTS = [
  { username: 'demo.admin', labelKey: 'login.demoAdmin', color: '#0284c7' },
  { username: 'demo.planner', labelKey: 'login.demoPlanner', color: '#059669' },
  { username: 'demo.finance', labelKey: 'login.demoFinance', color: '#7c3aed' },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [username, setUsername] = useState('demo.admin');
  const [password, setPassword] = useState('Demo@1234');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const doLogin = async (u: string, p: string) => {
    setError('');
    setSubmitting(true);
    try {
      await login(u, p);
      navigate('/');
    } catch (err: unknown) {
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      setError(t(`errors.${code || 'INVALID_CREDENTIALS'}`, { defaultValue: t('errors.INVALID_CREDENTIALS') }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(circle at top right, #e0f2fe 0%, #f8fafc 55%, #ecfdf5 100%)',
        p: 2,
      }}
    >
      <Card sx={{ width: '100%', maxWidth: 440, borderRadius: '16px', border: '1px solid #e2e8f0' }} elevation={0}>
        <CardContent sx={{ p: 4 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 3 }}>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Box
                sx={{
                  width: 42,
                  height: 42,
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #0284c7 0%, #10b981 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                }}
              >
                <HubIcon />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a' }}>
                  {t('common.appName')}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b' }}>
                  {t('login.subtitle')}
                </Typography>
              </Box>
            </Stack>
            <LanguageSwitcher />
          </Stack>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          <Stack
            component="form"
            spacing={2}
            onSubmit={(e) => {
              e.preventDefault();
              doLogin(username, password);
            }}
          >
            <TextField
              label={t('login.username')}
              size="small"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              fullWidth
            />
            <TextField
              label={t('login.password')}
              type="password"
              size="small"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              fullWidth
            />
            <Button
              type="submit"
              variant="contained"
              disabled={submitting}
              startIcon={<LoginIcon />}
              sx={{ py: 1.1, fontWeight: 700, borderRadius: '10px', textTransform: 'none' }}
            >
              {submitting ? t('login.signingIn') : t('login.signIn')}
            </Button>
          </Stack>

          <Divider sx={{ my: 2.5 }}>
            <Typography variant="caption" sx={{ color: '#94a3b8' }}>
              {t('login.demoDivider')}
            </Typography>
          </Divider>

          <Stack direction="row" flexWrap="wrap" gap={1}>
            {DEMO_ACCOUNTS.map((acc) => (
              <Chip
                key={acc.username}
                label={t(acc.labelKey)}
                clickable
                onClick={() => {
                  setUsername(acc.username);
                  setPassword('Demo@1234');
                  doLogin(acc.username, 'Demo@1234');
                }}
                sx={{
                  fontWeight: 600,
                  borderColor: acc.color,
                  color: acc.color,
                }}
                variant="outlined"
              />
            ))}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
};
