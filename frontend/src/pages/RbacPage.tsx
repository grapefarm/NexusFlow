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
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { MenuItemDto, RoleItem } from '../types/portal';

export const RbacPage: React.FC = () => {
  const { refreshUser } = useAuth();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [menus, setMenus] = useState<MenuItemDto[]>([]);

  const loadData = async () => {
    const [rRes, mRes] = await Promise.all([
      api.get<RoleItem[]>('/rbac/roles'),
      api.get<MenuItemDto[]>('/rbac/menus'),
    ]);
    setRoles(rRes.data);
    setMenus(mRes.data);
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleMenu = async (role: RoleItem, menuCode: string) => {
    const exists = role.allowedMenuCodes.includes(menuCode);
    const next = exists
      ? role.allowedMenuCodes.filter((c) => c !== menuCode)
      : [...role.allowedMenuCodes, menuCode];

    await api.put(`/rbac/roles/${role.id}/menus`, { allowedMenuCodes: next });
    await loadData();
    await refreshUser();
  };

  return (
    <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
      <CardContent>
        <Stack sx={{ mb: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
            Role & Menu Access Matrix
          </Typography>
          <Typography variant="caption" sx={{ color: '#64748b' }}>
            Every permission toggle is persisted to the database and recorded in the Global Audit Trail
          </Typography>
        </Stack>

        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f8fafc' }}>
              <TableCell sx={{ fontWeight: 700 }}>Role</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Allowed Modules</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {roles.map((role) => (
              <TableRow key={role.id}>
                <TableCell sx={{ fontWeight: 700 }}>{role.name} ({role.code})</TableCell>
                <TableCell sx={{ color: '#64748b' }}>{role.description}</TableCell>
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
                        label={<Typography variant="caption" sx={{ fontWeight: 600 }}>{m.title}</Typography>}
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
