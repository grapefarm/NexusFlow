import React, { useState } from 'react';
import {
  AppBar,
  Box,
  Button,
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
  useMediaQuery,
  useTheme,
} from '@mui/material';
import DashboardIcon from '@mui/icons-material/Dashboard';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssessmentIcon from '@mui/icons-material/Assessment';
import PolicyIcon from '@mui/icons-material/Policy';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import LogoutIcon from '@mui/icons-material/Logout';
import HubIcon from '@mui/icons-material/Hub';
import MenuIcon from '@mui/icons-material/Menu';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ViewCompactIcon from '@mui/icons-material/ViewCompact';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import ChecklistRtlIcon from '@mui/icons-material/ChecklistRtl';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useDensity } from '../context/DensityContext';
import { useOnboarding } from '../context/OnboardingContext';
import { tokens } from '../theme/tokens';
import { LanguageSwitcher } from './LanguageSwitcher';

const SIDEBAR_STORAGE_KEY = 'nexusflow_sidebar';

const readInitialCollapsed = (): boolean => {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'collapsed';
  } catch {
    return false;
  }
};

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
  const { density, toggleDensity } = useDensity();
  const { hasQuestAccess, dismissed, reopen } = useOnboarding();
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isCompactTopBar = useMediaQuery('(max-width: 1000px)');
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? 'collapsed' : 'expanded');
    } catch {
      // ignore storage access errors
    }
  };

  const drawerWidth = isMobile
    ? tokens.layout.sidebarExpanded
    : collapsed
      ? tokens.layout.sidebarCollapsed
      : tokens.layout.sidebarExpanded;

  const currentMenu = user?.allowedMenus.find((m) => m.routePath === location.pathname);
  const currentMenuTitle = currentMenu
    ? t(`menus.${currentMenu.code}`, { defaultValue: currentMenu.title })
    : t('common.appName');

  const drawerContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box
        sx={{
          height: tokens.layout.topBar,
          px: collapsed && !isMobile ? 1 : 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed && !isMobile ? 'center' : 'space-between',
          borderBottom: (th) => `1px solid ${th.palette.divider}`,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          <Box
            sx={{
              width: 28,
              height: 28,
              borderRadius: `${tokens.radius.md}px`,
              backgroundColor: 'neutral.900',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'neutral.0',
              flexShrink: 0,
            }}
          >
            <HubIcon sx={{ fontSize: 16 }} />
          </Box>
          {(!collapsed || isMobile) && (
            <Typography variant="subtitle1" noWrap sx={{ color: 'text.primary', fontWeight: 700 }}>
              {t('common.appName')}
            </Typography>
          )}
        </Box>
        {!isMobile && !collapsed && (
          <Tooltip title={t('common.collapseSidebar')}>
            <IconButton size="small" onClick={toggleCollapsed} aria-label={t('common.collapseSidebar')}>
              <ChevronLeftIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      <List sx={{ px: 1, pt: 1, flexGrow: 1 }}>
        {user?.allowedMenus.map((menu) => {
          const active = location.pathname === menu.routePath;
          const label = t(`menus.${menu.code}`, { defaultValue: menu.title });
          const button = (
            <ListItemButton
              key={menu.code}
              selected={active}
              onClick={() => {
                navigate(menu.routePath);
                if (isMobile) setMobileOpen(false);
              }}
              sx={{
                borderRadius: `${tokens.radius.md}px`,
                mb: 0.5,
                px: collapsed && !isMobile ? 1.25 : 1.5,
                justifyContent: collapsed && !isMobile ? 'center' : 'flex-start',
                color: active ? 'text.primary' : 'text.secondary',
                borderLeft: (th) =>
                  active ? `2px solid ${th.palette.accent[600]}` : '2px solid transparent',
                '&.Mui-selected': {
                  backgroundColor: 'neutral.100',
                  '&:hover': { backgroundColor: 'neutral.200' },
                },
                '&:hover': { backgroundColor: 'neutral.50' },
              }}
            >
              <ListItemIcon
                sx={{
                  minWidth: collapsed && !isMobile ? 0 : 32,
                  color: active ? 'accent.600' : 'text.secondary',
                  justifyContent: 'center',
                }}
              >
                {renderMenuIcon(menu.iconName)}
              </ListItemIcon>
              {(!collapsed || isMobile) && (
                <ListItemText
                  primary={label}
                  primaryTypographyProps={{
                    variant: 'body2',
                    fontWeight: active ? 500 : 400,
                    noWrap: true,
                  }}
                />
              )}
            </ListItemButton>
          );

          return collapsed && !isMobile ? (
            <Tooltip key={menu.code} title={label} placement="right">
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
      </List>

      {!isMobile && collapsed && (
        <Box sx={{ p: 1, display: 'flex', justifyContent: 'center', borderTop: (th) => `1px solid ${th.palette.divider}` }}>
          <Tooltip title={t('common.expandSidebar')} placement="right">
            <IconButton size="small" onClick={toggleCollapsed} aria-label={t('common.expandSidebar')}>
              <ChevronRightIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: 'background.default' }}>
      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={isMobile ? mobileOpen : true}
        onClose={() => setMobileOpen(false)}
        sx={{
          width: isMobile ? 0 : drawerWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: drawerWidth,
            boxSizing: 'border-box',
          },
        }}
      >
        {drawerContent}
      </Drawer>

      <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <AppBar position="sticky">
          <Toolbar
            variant="dense"
            sx={{
              justifyContent: 'space-between',
              gap: 1.5,
              minHeight: tokens.layout.topBar,
              height: tokens.layout.topBar,
              px: 2,
              overflow: 'hidden',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flexShrink: 1 }}>
              {isMobile && (
                <IconButton
                  size="small"
                  edge="start"
                  onClick={() => setMobileOpen(true)}
                  aria-label={t('common.openNavigation')}
                >
                  <MenuIcon fontSize="small" />
                </IconButton>
              )}
              <Typography variant="body2" noWrap sx={{ color: 'text.secondary', fontWeight: 500 }}>
                {currentMenuTitle}
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flexShrink: 0 }}>
              {hasQuestAccess && dismissed && (
                isCompactTopBar ? (
                  <Tooltip title={t('onboarding.openEntry')}>
                    <IconButton
                      size="small"
                      aria-label={t('onboarding.openEntry')}
                      onClick={() => {
                        reopen();
                        if (location.pathname !== '/') {
                          navigate('/');
                        }
                      }}
                      sx={{
                        border: (th) => `1px solid ${th.palette.neutral[300]}`,
                        borderRadius: `${tokens.radius.md}px`,
                      }}
                    >
                      <ChecklistRtlIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                ) : (
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ChecklistRtlIcon fontSize="small" />}
                    onClick={() => {
                      reopen();
                      if (location.pathname !== '/') {
                        navigate('/');
                      }
                    }}
                    sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                  >
                    {t('onboarding.openEntry')}
                  </Button>
                )
              )}
              <LanguageSwitcher />
              <Tooltip
                title={`${t('common.density')}: ${
                  density === 'compact' ? t('common.densityCompact') : t('common.densityComfortable')
                }`}
              >
                <IconButton
                  size="small"
                  onClick={toggleDensity}
                  aria-label={t('common.density')}
                  sx={{
                    border: (th) => `1px solid ${th.palette.neutral[300]}`,
                    borderRadius: `${tokens.radius.md}px`,
                    px: 1,
                    gap: 0.5,
                  }}
                >
                  {density === 'compact' ? (
                    <ViewCompactIcon sx={{ fontSize: 16, color: 'text.primary' }} />
                  ) : (
                    <ViewAgendaIcon sx={{ fontSize: 16, color: 'text.primary' }} />
                  )}
                  <Typography variant="caption" sx={{ color: 'text.primary', fontWeight: 500 }}>
                    {density === 'compact' ? t('common.densityCompact') : t('common.densityComfortable')}
                  </Typography>
                </IconButton>
              </Tooltip>
              <Chip
                size="small"
                label={user?.roleName}
                sx={{
                  backgroundColor: 'neutral.100',
                  color: 'text.primary',
                  border: (th) => `1px solid ${th.palette.neutral[200]}`,
                  maxWidth: isCompactTopBar ? 110 : undefined,
                }}
              />
              <Typography
                variant="body2"
                noWrap
                sx={{
                  fontWeight: 500,
                  color: 'text.primary',
                  display: { xs: 'none', sm: 'block' },
                  maxWidth: isCompactTopBar ? 110 : { sm: 160, md: 220 },
                }}
              >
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

        <Box
          sx={{
            p: 3,
            flexGrow: 1,
            minWidth: 0,
            maxWidth: tokens.layout.contentMaxWidth,
            width: '100%',
            mx: 'auto',
            boxSizing: 'border-box',
          }}
        >
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
};
