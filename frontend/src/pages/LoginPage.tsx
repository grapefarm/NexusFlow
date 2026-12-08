import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import HubIcon from '@mui/icons-material/Hub';
import LoginIcon from '@mui/icons-material/Login';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { resetUnauthorizedFlag } from '../services/api';
import { getApiErrorMessage } from '../utils/errorHandling';

const DEMO_USERNAME = 'demo.admin';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true';

  const doLogin = async (u: string, p: string) => {
    setError('');
    setSubmitting(true);
    try {
      await login(u, p);
      resetUnauthorizedFlag();
      navigate('/');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, t, 'errors.INVALID_CREDENTIALS'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFillDemoAdmin = () => {
    if (import.meta.env.VITE_DEMO_MODE === 'true') {
      setError('');
      setUsername(DEMO_USERNAME);
      setPassword('Demo@1234');
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'background.default',
        p: 2,
      }}
    >
      <Card sx={{ width: '100%', maxWidth: 400, borderRadius: 2 }}>
        <CardContent sx={{ p: 4 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2.5 }}>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: 1.5,
                  backgroundColor: 'neutral.900',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'neutral.0',
                }}
              >
                <HubIcon fontSize="small" />
              </Box>
              <Box>
                <Typography variant="h2" sx={{ color: 'text.primary' }}>
                  {t('common.appName')}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('login.subtitle')}
                </Typography>
              </Box>
            </Stack>
            <LanguageSwitcher />
          </Stack>

          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5 }}>
            {t('login.welcome')}
          </Typography>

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
              autoComplete="username"
              fullWidth
            />
            <TextField
              label={t('login.password')}
              type="password"
              size="small"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              fullWidth
            />

            {error && (
              <Alert severity="error" role="alert">
                {error}
              </Alert>
            )}

            <Button
              type="submit"
              variant="contained"
              disabled={submitting}
              startIcon={<LoginIcon />}
              sx={{ py: 1.1, fontWeight: 700 }}
            >
              {submitting ? t('login.signingIn') : t('login.signIn')}
            </Button>
          </Stack>

          {isDemoMode && (
            <>
              <Divider sx={{ my: 2.5 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('login.demoDivider')}
                </Typography>
              </Divider>

              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1.5,
                  border: '1px solid',
                  borderColor: 'divider',
                  backgroundColor: 'background.default',
                }}
              >
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}>
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 500, color: 'text.primary' }}>
                      {t('login.demoAdminName')}
                    </Typography>
                    <Typography variant="code" sx={{ color: 'text.secondary' }}>
                      {DEMO_USERNAME}
                    </Typography>
                  </Box>
                  <Button
                    type="button"
                    size="small"
                    variant="outlined"
                    startIcon={<PersonOutlineIcon fontSize="small" />}
                    onClick={handleFillDemoAdmin}
                  >
                    {t('login.demoFillAdmin')}
                  </Button>
                </Stack>
                <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>
                  {t('login.demoHint')}
                </Typography>
              </Box>
            </>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
