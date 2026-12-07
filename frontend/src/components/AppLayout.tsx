import React from 'react';
import {
  AppBar,
  Box,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssessmentIcon from '@mui/icons-material/Assessment';
import PolicyIcon from '@mui/icons-material/Policy';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import LogoutIcon from '@mui/icons-material/Logout';
import HubIcon from '@mui/icons-material/Hub';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { LanguageSwitcher } from './LanguageSwitcher';

const DRAWER_WIDTH = 248;

const renderMenuIcon = (name: string) => {
  switch (name) {
    case 'AccountTree':
      return <AccountTreeIcon fontSize="small" />;
    case 'Assessment':
      return <AssessmentIcon fontSize="small" />;
    case 'Policy':
      return <PolicyIcon fontSize="small" />;
    case 'AdminPanelSettings':
      return <AdminPanelSettingsIcon fontSize="small" />;
    case 'Inventory2':
      return <Inventory2Icon fontSize="small" />;
    default:
      return <DashboardIcon fontSize="small" />;
  }
};

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  const currentMenu = user?.allowedMenus.find((m) => m.routePath === location.pathname);
  const currentMenuTitle = currentMenu
    ? t(`menus.${currentMenu.code}`, { defaultValue: currentMenu.title })
    : t('common.appName');

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      <Drawer
        variant="permanent"
        sx={{
          width: DRAWER_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            backgroundColor: '#0f172a',
            color: '#e2e8f0',
            borderRight: 'none',
          },
        }}
      >
        <Box sx={{ px: 2.5, py: 2.25, display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box
            sx={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #0284c7 0%, #10b981 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
            }}
          >
            <HubIcon fontSize="small" />
          </Box>
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 800, letterSpacing: '-0.02em', color: '#fff', lineHeight: 1.1 }}>
              {t('common.appName')}
            </Typography>
            <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.7rem' }}>
              {t('common.appSubtitle')}
            </Typography>
          </Box>
        </Box>

        <List sx={{ px: 1.5, pt: 1 }}>
          {user?.allowedMenus.map((menu) => {
            const active = location.pathname === menu.routePath;
            return (
              <ListItemButton
                key={menu.code}
                selected={active}
                onClick={() => navigate(menu.routePath)}
                sx={{
                  borderRadius: '10px',
                  mb: 0.5,
                  color: active ? '#ffffff' : '#cbd5e1',
                  backgroundColor: active ? 'rgba(2, 132, 199, 0.28) !important' : 'transparent',
                  '&:hover': { backgroundColor: 'rgba(148, 163, 184, 0.12)' },
                }}
              >
                <ListItemIcon sx={{ minWidth: 36, color: active ? '#38bdf8' : '#94a3b8' }}>
                  {renderMenuIcon(menu.iconName)}
                </ListItemIcon>
                <ListItemText
                  primary={t(`menus.${menu.code}`, { defaultValue: menu.title })}
                  primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: active ? 700 : 500 }}
                />
              </ListItemButton>
            );
          })}
        </List>
      </Drawer>

      <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <AppBar
          position="sticky"
          elevation={0}
          sx={{
            backgroundColor: '#ffffff',
            color: '#0f172a',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', minHeight: '60px !important' }}>
            <Typography variant="subtitle2" sx={{ color: '#64748b', fontWeight: 600 }}>
              {currentMenuTitle}
            </Typography>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <LanguageSwitcher />
              <Chip
                size="small"
                label={user?.roleName}
                sx={{ backgroundColor: '#ecfdf5', color: '#047857', fontWeight: 700 }}
              />
              <Typography variant="body2" sx={{ fontWeight: 600, color: '#334155' }}>
                {user?.displayName}
              </Typography>
              <Tooltip title={t('common.signOut')}>
                <IconButton
                  size="small"
                  onClick={() => {
                    logout();
                    navigate('/login');
                  }}
                >
                  <LogoutIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
          </Toolbar>
        </AppBar>

        <Box sx={{ p: 3, flexGrow: 1, maxWidth: 1600, width: '100%', mx: 'auto', boxSizing: 'border-box' }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
};
