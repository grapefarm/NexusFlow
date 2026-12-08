import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { ToastProvider } from '../components/feedback/ToastProvider';
import { ConfirmProvider } from '../components/feedback/ConfirmProvider';
import { BomPage } from '../pages/BomPage';
import { server } from './setup';

const mockBomItem = {
  id: 1,
  itemCode: 'NX-SPK-PRO',
  itemName: 'Nexus Smart Speaker Pro',
  specification: 'Wi-Fi 6',
  itemType: 'Finished',
  unit: 'PCS',
  standardBatchSize: 50,
  unitCost: 83.1658,
};

const mockExplosion = {
  rootItem: mockBomItem,
  plannedQty: 120,
  fullBatches: 2,
  tailQty: 20,
  tailRatio: 0.4,
  tree: {
    itemId: 1,
    itemCode: 'NX-SPK-PRO',
    itemName: 'Nexus Smart Speaker Pro',
    specification: 'Wi-Fi 6',
    itemType: 'Finished',
    unit: 'PCS',
    quantityPerBatch: 50,
    scrapRatePercent: 0,
    requiredQty: 120,
    estimatedCost: 9979.9,
    level: 0,
    children: [],
  },
  flattenedMaterials: [],
  totalEstimatedCost: 9979.9,
};

describe('BomPage MRP selection & shortage highlight', () => {
  it('disables non-active work orders, prunes stale selections on reload, and highlights shortage > 0', async () => {
    await i18n.changeLanguage('en');

    let workOrdersPhase = 1;
    server.use(
      http.get('/api/bom/items', () => HttpResponse.json([mockBomItem])),
      http.get('/api/bom/explode/1', () => HttpResponse.json(mockExplosion)),
      http.get('/api/bom/items/1/standard-cost', () =>
        HttpResponse.json({
          itemId: 1,
          itemCode: 'NX-SPK-PRO',
          itemName: 'Nexus Smart Speaker Pro',
          itemType: 'Finished',
          unit: 'PCS',
          standardCost: 83.1658,
          referenceUnitCost: 83.1658,
          isRolledUp: true,
        })
      ),
      http.get('/api/bom/work-orders', () => {
        if (workOrdersPhase === 1) {
          return HttpResponse.json([
            {
              id: 101,
              orderNo: 'WO-ACTIVE-01',
              bomItemId: 1,
              itemCode: 'NX-SPK-PRO',
              itemName: 'Nexus Smart Speaker Pro',
              plannedQty: 50,
              completedQty: 0,
              isFullyIssued: false,
              status: 'Released',
              plannedDate: '2026-12-01',
              notes: '',
            },
            {
              id: 102,
              orderNo: 'WO-DONE-02',
              bomItemId: 1,
              itemCode: 'NX-SPK-PRO',
              itemName: 'Nexus Smart Speaker Pro',
              plannedQty: 50,
              completedQty: 50,
              isFullyIssued: true,
              status: 'Completed',
              plannedDate: '2026-12-01',
              notes: '',
            },
          ]);
        }
        return HttpResponse.json([
          {
            id: 101,
            orderNo: 'WO-ACTIVE-01',
            bomItemId: 1,
            itemCode: 'NX-SPK-PRO',
            itemName: 'Nexus Smart Speaker Pro',
            plannedQty: 50,
            completedQty: 50,
            isFullyIssued: true,
            status: 'Completed',
            plannedDate: '2026-12-01',
            notes: '',
          },
        ]);
      }),
      http.post('/api/mrp/shortage', () =>
        HttpResponse.json({
          calculatedAt: '2026-12-07T08:00:00Z',
          workOrderCount: 1,
          shortageItemCount: 1,
          items: [
            {
              itemId: 4,
              itemCode: 'IC-DSP-880',
              name: 'Quad-Core Audio DSP IC',
              itemType: 'RawMaterial',
              uom: 'PCS',
              grossRequirement: 120,
              alreadyIssued: 0,
              netRequirement: 120,
              onHand: 80,
              shortage: 40,
              sources: [
                {
                  type: 'WorkOrder',
                  workOrderId: 101,
                  orderNo: 'WO-ACTIVE-01',
                  parentItemCode: null,
                  requiredQty: 120,
                  alreadyIssuedQty: 0,
                  netToIssueQty: 120,
                  qty: null,
                },
              ],
            },
          ],
        })
      ),
      http.patch('/api/bom/work-orders/101/cancel', () =>
        HttpResponse.json({
          id: 101,
          orderNo: 'WO-ACTIVE-01',
          bomItemId: 1,
          itemCode: 'NX-SPK-PRO',
          itemName: 'Nexus Smart Speaker Pro',
          plannedQty: 50,
          completedQty: 50,
          isFullyIssued: true,
          status: 'Completed',
          plannedDate: '2026-12-01',
          notes: '',
        })
      )
    );

    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
          <ToastProvider>
            <ConfirmProvider>
              <MemoryRouter>
                <BomPage />
              </MemoryRouter>
            </ConfirmProvider>
          </ToastProvider>
        </ThemeProvider>
      </I18nextProvider>
    );

    const activeRow = await screen.findByText('WO-ACTIVE-01');
    expect(activeRow).toBeInTheDocument();

    const checkboxes = screen.getAllByRole('checkbox');
    // checkboxes[0] is select-all, checkboxes[1] is WO-ACTIVE-01, checkboxes[2] is WO-DONE-02
    expect(checkboxes[1]).toBeEnabled();
    expect(checkboxes[2]).toBeDisabled();

    // Select WO-ACTIVE-01 and run MRP shortage calculation
    await user.click(checkboxes[1]);
    const mrpBtn = screen.getByRole('button', { name: /calculate mrp shortage \(1\)/i });
    expect(mrpBtn).toBeEnabled();

    await user.click(mrpBtn);

    // Shortage item IC-DSP-880 should appear with shortage chip "40"
    expect(await screen.findByText('IC-DSP-880')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();

    // Simulate reload where WO-ACTIVE-01 transitions to Completed -> selected count must reset to 0
    workOrdersPhase = 2;
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    await user.click(await screen.findByRole('button', { name: /cancel work order/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /calculate mrp shortage \(0\)/i })).toBeDisabled();
    });
  });
});
