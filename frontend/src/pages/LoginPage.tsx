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
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { username: 'demo.admin', label: 'Admin (Full Access)', color: '#0284c7' },
  { username: 'demo.planner', label: 'Planner (BOM & MRP)', color: '#059669' },
  { username: 'demo.finance', label: 'Finance (Ledger & Excel)', color: '#7c3aed' },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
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
    } catch {
      setError('Invalid credentials. Please use one of the demo accounts below.');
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
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 3 }}>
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
                NexusFlow
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b' }}>
                Enterprise Operations & Manufacturing Portal
              </Typography>
            </Box>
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
              label="Username"
              size="small"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              fullWidth
            />
            <TextField
              label="Password"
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
              {submitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </Stack>

          <Divider sx={{ my: 2.5 }}>
            <Typography variant="caption" sx={{ color: '#94a3b8' }}>
              One-Click Interviewer Demo
            </Typography>
          </Divider>

          <Stack direction="row" flexWrap="wrap" gap={1}>
            {DEMO_ACCOUNTS.map((acc) => (
              <Chip
                key={acc.username}
                label={acc.label}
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
