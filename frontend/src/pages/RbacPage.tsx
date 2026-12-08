import React, { useEffect, useState } from 'react';
import {
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/feedback/ToastProvider';
import type { MenuItemDto, RoleItem } from '../types/portal';
import { getApiErrorMessage } from '../utils/errorHandling';

export const RbacPage: React.FC = () => {
  const { refreshUser } = useAuth();
  const { t } = useTranslation();
  const toast = useToast();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [menus, setMenus] = useState<MenuItemDto[]>([]);

  const loadData = async () => {
    try {
      const [rRes, mRes] = await Promise.all([
        api.get<RoleItem[]>('/rbac/roles'),
        api.get<MenuItemDto[]>('/rbac/menus'),
      ]);
      setRoles(rRes.data);
      setMenus(mRes.data);
    } catch {
      // Handled by global API error interceptor
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleMenu = async (role: RoleItem, menuCode: string) => {
    const exists = role.allowedMenuCodes.includes(menuCode);
    const next = exists
      ? role.allowedMenuCodes.filter((c) => c !== menuCode)
      : [...role.allowedMenuCodes, menuCode];

    try {
      await api.put(`/rbac/roles/${role.id}/menus`, { allowedMenuCodes: next }, { meta: { handled: true } });
      toast.success(t('toast.rbacUpdated'));
      await loadData();
      await refreshUser();
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, t));
    }
  };

  return (
    <Card>
      <CardContent>
        <Stack sx={{ mb: 2 }}>
          <Typography variant="subtitle1">
            {t('rbac.title')}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {t('rbac.subtitle')}
          </Typography>
        </Stack>

        <Table>
          <TableHead>
            <TableRow>
              <TableCell>{t('rbac.role')}</TableCell>
              <TableCell>{t('rbac.description')}</TableCell>
              <TableCell>{t('rbac.allowedModules')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {roles.map((role) => (
              <TableRow key={role.id}>
                <TableCell sx={{ fontWeight: 500 }}>{role.name} ({role.code})</TableCell>
                <TableCell sx={{ color: 'text.secondary' }}>{role.description}</TableCell>
                <TableCell>
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    {menus.map((m) => (
                      <FormControlLabel
                        key={m.code}
                        control={
                          <Checkbox
                            size="small"
                            checked={role.allowedMenuCodes.includes(m.code)}
                            disabled={role.code === 'ADMIN' && m.code === 'RBAC_ADMIN'}
                            onChange={() => toggleMenu(role, m.code)}
                          />
                        }
                        label={
                          <Typography variant="caption" sx={{ fontWeight: 500 }}>
                            {t(`menus.${m.code}`, { defaultValue: m.title })}
                          </Typography>
                        }
                      />
                    ))}
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};
