import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { ToastProvider } from '../components/feedback/ToastProvider';
import { ConfirmProvider } from '../components/feedback/ConfirmProvider';
import { BomPage } from '../pages/BomPage';
import { server } from './setup';

const mockItems = [
  {
    id: 1,
    itemCode: 'NX-SPK-PRO',
    itemName: 'Nexus Smart Speaker Pro',
    specification: 'Wi-Fi 6',
    itemType: 'Finished',
    unit: 'PCS',
    standardBatchSize: 50,
    unitCost: 83.1658,
  },
  {
    id: 2,
    itemCode: 'NX-HUB-MINI',
    itemName: 'Nexus Edge IoT Hub Mini',
    specification: 'Zigbee',
    itemType: 'Finished',
    unit: 'PCS',
    standardBatchSize: 100,
    unitCost: 25.0,
  },
];

const makeExplosion = (itemId: number, qty: number) => ({
  rootItem: mockItems.find((i) => i.id === itemId) ?? mockItems[0],
  plannedQty: qty,
  fullBatches: Math.floor(qty / 50),
  tailQty: qty % 50,
  tailRatio: (qty % 50) / 50,
  tree: {
    itemId,
    itemCode: itemId === 2 ? 'NX-HUB-MINI' : 'NX-SPK-PRO',
    itemName: itemId === 2 ? 'Nexus Edge IoT Hub Mini' : 'Nexus Smart Speaker Pro',
    specification: '',
    itemType: 'Finished',
    unit: 'PCS',
    quantityPerBatch: 1,
    scrapRatePercent: 0,
    requiredQty: qty,
    estimatedCost: qty * 10,
    level: 0,
    children: [
      {
        itemId: 30,
        itemCode: 'CAP-470UF',
        itemName: 'Polymer Capacitor',
        specification: '470uF',
        itemType: 'RawMaterial',
        unit: 'PCS',
        quantityPerBatch: 2,
        scrapRatePercent: 0,
        requiredQty: qty * 2,
        estimatedCost: qty * 2,
        level: 1,
        children: [],
      },
    ],
  },
  flattenedMaterials: [],
  totalEstimatedCost: qty * 10,
});

const LocationEcho = () => {
  const loc = useLocation();
  return <div data-testid="location-search">{loc.search}</div>;
};

const renderBomPage = (initialEntry = '/bom') =>
  render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
        <ToastProvider>
          <ConfirmProvider>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route
                  path="/bom"
                  element={
                    <>
                      <BomPage />
                      <LocationEcho />
                    </>
                  }
                />
              </Routes>
            </MemoryRouter>
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nextProvider>
  );

describe('BomPage R4b', () => {
  it('re-explodes via API on N change, restores URL state, and cleans invalid bomId', async () => {
    await i18n.changeLanguage('en');
    const explodeCalls: Array<{ id: string; qty: string | null }> = [];

    server.use(
      http.get('/api/bom/items', () => HttpResponse.json(mockItems)),
      http.get('/api/bom/work-orders', () => HttpResponse.json([])),
      http.get('/api/bom/explode/:id', ({ params, request }) => {
        const url = new URL(request.url);
        explodeCalls.push({ id: String(params.id), qty: url.searchParams.get('qty') });
        return HttpResponse.json(makeExplosion(Number(params.id), Number(url.searchParams.get('qty') ?? 120)));
      }),
      http.get('/api/bom/items/:id/standard-cost', ({ params }) =>
        HttpResponse.json({ itemId: Number(params.id), standardCost: 50, currency: 'USD' })
      )
    );

    // 1. Valid URL state ?bomId=2&qty=60&q=CAP
    const { unmount } = renderBomPage('/bom?bomId=2&qty=60&q=CAP');
    await waitFor(() => {
      expect(screen.getByText('NX-HUB-MINI')).toBeInTheDocument();
      expect(screen.getByTestId('bom-tree-match-count')).toHaveTextContent('1 matches');
    });
    expect(explodeCalls.some((c) => c.id === '2' && c.qty === '60')).toBe(true);

    // Change Planned Quantity to 80 -> debounced explode call for 80
    const qtyInput = screen.getByLabelText('Planned Quantity');
    fireEvent.change(qtyInput, { target: { value: '80' } });
    await waitFor(
      () => {
        expect(explodeCalls.some((c) => c.id === '2' && c.qty === '80')).toBe(true);
      },
      { timeout: 2000 }
    );
    unmount();

    // 2. Non-existent ?bomId=999 -> error toast and URL param removed
    renderBomPage('/bom?bomId=999');
    await waitFor(() => {
      expect(screen.getByText('BOM item not found.')).toBeInTheDocument();
      expect(screen.getByTestId('location-search').textContent).not.toContain('bomId=999');
    });
  });

  it('shows MRP readiness X/Y, stable sort, precision formatting, and All Materials Ready banner', async () => {
    await i18n.changeLanguage('en');

    const activeWo = {
      id: 10,
      orderNo: 'WO-202612-0010',
      bomItemId: 1,
      itemCode: 'NX-SPK-PRO',
      itemName: 'Nexus Smart Speaker Pro',
      plannedQty: 10,
      completedQty: 0,
      plannedDate: '2026-12-10',
      status: 'Planned',
      notes: 'MRP test',
      isFullyIssued: false,
      createdAt: '2026-12-10T00:00:00Z',
    };

    let mrpMode: 'shortage' | 'ready' = 'shortage';

    server.use(
      http.get('/api/bom/items', () => HttpResponse.json(mockItems)),
      http.get('/api/bom/work-orders', () => HttpResponse.json([activeWo])),
      http.get('/api/bom/explode/:id', () => HttpResponse.json(makeExplosion(1, 120))),
      http.get('/api/bom/items/:id/standard-cost', () =>
        HttpResponse.json({ itemId: 1, standardCost: 50, currency: 'USD' })
      ),
      http.post('/api/mrp/shortage', () => {
        if (mrpMode === 'ready') {
          return HttpResponse.json({
            calculatedAt: '2026-12-10T02:00:00Z',
            workOrderCount: 1,
            shortageItemCount: 0,
            items: [
              {
                itemId: 30,
                itemCode: 'CAP-470UF',
                name: 'Capacitor',
                itemType: 'RawMaterial',
                uom: 'PCS',
                grossRequirement: 10,
                alreadyIssued: 0,
                netRequirement: 10,
                onHand: 50,
                shortage: 0,
                sources: [],
              },
            ],
          });
        }
        return HttpResponse.json({
          calculatedAt: '2026-12-10T02:00:00Z',
          workOrderCount: 1,
          shortageItemCount: 2,
          items: [
            {
              itemId: 31,
              itemCode: 'RES-10K',
              name: 'Resistor',
              itemType: 'RawMaterial',
              uom: 'PCS',
              grossRequirement: 10,
              alreadyIssued: 0,
              netRequirement: 10,
              onHand: 20,
              shortage: 0,
              sources: [],
            },
            {
              itemId: 32,
              itemCode: 'IND-22UH',
              name: 'Inductor',
              itemType: 'RawMaterial',
              uom: 'PCS',
              grossRequirement: 20.200000001,
              alreadyIssued: 0,
              netRequirement: 20.200000001,
              onHand: 5,
              shortage: 15.200000001,
              sources: [],
            },
            {
              itemId: 33,
              itemCode: 'ENC-ALU',
              name: 'Enclosure',
              itemType: 'RawMaterial',
              uom: 'PCS',
              grossRequirement: 15.2,
              alreadyIssued: 0,
              netRequirement: 15.2,
              onHand: 0,
              shortage: 15.200000001,
              sources: [],
            },
          ],
        });
      })
    );

    renderBomPage('/bom');
    await waitFor(() => {
      expect(screen.getByLabelText('select WO-202612-0010')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText('select WO-202612-0010'));
    fireEvent.click(screen.getByRole('button', { name: /Calculate MRP Shortage/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mrp-readiness-summary')).toHaveTextContent('1 / 3 items ready');
    });

    // Precision: 20.200000001 -> 20.2, 15.200000001 -> 15.2
    expect(screen.getByText('20.2')).toBeInTheDocument();
    // Tie-break on equal shortage (15.2): ENC-ALU comes before IND-22UH
    const mrpCard = document.getElementById('mrp')!;
    const codes = Array.from(mrpCard.querySelectorAll('tbody tr')).map(
      (tr) => tr.querySelector('span')?.textContent ?? tr.textContent
    );
    const encIdx = codes.findIndex((c) => c?.includes('ENC-ALU'));
    const indIdx = codes.findIndex((c) => c?.includes('IND-22UH'));
    const resIdx = codes.findIndex((c) => c?.includes('RES-10K'));
    expect(encIdx).toBeGreaterThanOrEqual(0);
    expect(encIdx).toBeLessThan(indIdx);
    expect(indIdx).toBeLessThan(resIdx);

    // Switch to all ready
    mrpMode = 'ready';
    fireEvent.click(screen.getByRole('button', { name: /Calculate MRP Shortage/i }));
    await waitFor(() => {
      expect(screen.getByTestId('mrp-all-ready-banner')).toBeInTheDocument();
      expect(screen.getByTestId('mrp-readiness-summary')).toHaveTextContent('1 / 1 items ready');
    });
  });

  it('only shows Work order not found for ?wo=999 after work orders load successfully, and maps Complete 400 ProblemDetails to field', async () => {
    await i18n.changeLanguage('en');

    // 1. Work orders load fails -> MUST NOT show "Work order not found."
    server.use(
      http.get('/api/bom/items', () => HttpResponse.json(mockItems)),
      http.get('/api/bom/work-orders', () => HttpResponse.json({ message: 'Server down' }, { status: 500 })),
      http.get('/api/bom/explode/:id', () => HttpResponse.json(makeExplosion(1, 120))),
      http.get('/api/bom/items/:id/standard-cost', () =>
        HttpResponse.json({ itemId: 1, standardCost: 50, currency: 'USD' })
      )
    );

    const { unmount } = renderBomPage('/bom?wo=999');
    await waitFor(() => {
      expect(screen.queryByText('Work order not found.')).not.toBeInTheDocument();
    });
    unmount();

    // 2. Work orders load succeeds with empty list -> shows "Work order not found." and clears ?wo=999
    server.use(
      http.get('/api/bom/work-orders', () => HttpResponse.json([]))
    );
    renderBomPage('/bom?wo=999');
    await waitFor(() => {
      expect(screen.getByText('Work order not found.')).toBeInTheDocument();
      expect(screen.getByTestId('location-search').textContent).not.toContain('wo=999');
    });
  });

  it('maps CompleteWorkOrder 400 ValidationProblemDetails errors.Qty to dialog field error', async () => {
    await i18n.changeLanguage('en');

    const inProgressWo = {
      id: 21,
      orderNo: 'WO-202612-0021',
      bomItemId: 1,
      itemCode: 'NX-SPK-PRO',
      itemName: 'Nexus Smart Speaker Pro',
      plannedQty: 20,
      completedQty: 0,
      plannedDate: '2026-12-10',
      status: 'InProgress',
      notes: 'Complete test',
      isFullyIssued: true,
      createdAt: '2026-12-10T00:00:00Z',
    };

    server.use(
      http.get('/api/bom/items', () => HttpResponse.json(mockItems)),
      http.get('/api/bom/work-orders', () => HttpResponse.json([inProgressWo])),
      http.get('/api/bom/explode/:id', () => HttpResponse.json(makeExplosion(1, 120))),
      http.get('/api/bom/items/:id/standard-cost', () =>
        HttpResponse.json({ itemId: 1, standardCost: 50, currency: 'USD' })
      ),
      http.post('/api/bom/work-orders/21/complete', () =>
        HttpResponse.json(
          {
            title: 'One or more validation errors occurred.',
            status: 400,
            errors: { Qty: ['Completed quantity must be a positive whole number.'] },
          },
          { status: 400 }
        )
      )
    );

    renderBomPage('/bom');
    await waitFor(() => {
      expect(screen.getByText('WO-202612-0021')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Complete Receipt' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Receipt' }));
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Complete/i }).length).toBeGreaterThan(0);
    });
    // Click Confirm on useConfirm dialog
    const confirmBtns = screen.getAllByRole('button', { name: /Complete/i });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);

    await waitFor(() => {
      expect(screen.getByText('Completed quantity must be a positive whole number.')).toBeInTheDocument();
    });
  });

  it('fetches /bom/items and /bom/work-orders only once across search, drawer open/close, and status chip clicks', async () => {
    await i18n.changeLanguage('en');
    let itemsCount = 0;
    let workOrdersCount = 0;

    const wo = {
      id: 31,
      orderNo: 'WO-202612-0031',
      bomItemId: 1,
      itemCode: 'NX-SPK-PRO',
      itemName: 'Nexus Smart Speaker Pro',
      plannedQty: 20,
      completedQty: 0,
      plannedDate: '2026-12-10',
      status: 'Planned',
      notes: 'Fetch once test',
      isFullyIssued: false,
      createdAt: '2026-12-10T00:00:00Z',
    };

    server.use(
      http.get('/api/bom/items', () => {
        itemsCount += 1;
        return HttpResponse.json(mockItems);
      }),
      http.get('/api/bom/work-orders', () => {
        workOrdersCount += 1;
        return HttpResponse.json([wo]);
      }),
      http.get('/api/bom/explode/:id', () => HttpResponse.json(makeExplosion(1, 120))),
      http.get('/api/bom/items/:id/standard-cost', () =>
        HttpResponse.json({ itemId: 1, standardCost: 50, currency: 'USD' })
      )
    );

    renderBomPage('/bom');
    await waitFor(() => {
      expect(screen.getByText('WO-202612-0031')).toBeInTheDocument();
    });
    expect(itemsCount).toBe(1);
    expect(workOrdersCount).toBe(1);

    // 1. Change BOM tree search string
    const searchInput = screen.getByPlaceholderText('Search item code or name');
    fireEvent.change(searchInput, { target: { value: 'CAP' } });
    await waitFor(() => {
      expect(screen.getByTestId('bom-tree-match-count')).toBeInTheDocument();
    });

    // 2. Open Drawer and close Drawer
    const woRow = screen.getByText('WO-202612-0031').closest('tr')!;
    fireEvent.click(woRow);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Close panel' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Close panel' })).not.toBeInTheDocument();
    });

    // 3. Click status filter chip
    fireEvent.click(screen.getByRole('button', { name: /Planned \(1\)/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-search').textContent).toContain('status=Planned');
    });

    expect(itemsCount).toBe(1);
    expect(workOrdersCount).toBe(1);
  });

  it('moves secondary actions into More actions menu below 1100px and renders cards below 600px', async () => {
    await i18n.changeLanguage('en');

    const plannedWo = {
      id: 41,
      orderNo: 'WO-202612-0041',
      bomItemId: 1,
      itemCode: 'NX-SPK-PRO',
      itemName: 'Nexus Smart Speaker Pro',
      plannedQty: 20,
      completedQty: 5,
      plannedDate: '2026-12-10',
      status: 'Planned',
      notes: 'Responsive test',
      isFullyIssued: false,
      createdAt: '2026-12-10T00:00:00Z',
    };

    server.use(
      http.get('/api/bom/items', () => HttpResponse.json(mockItems)),
      http.get('/api/bom/work-orders', () => HttpResponse.json([plannedWo])),
      http.get('/api/bom/explode/:id', () => HttpResponse.json(makeExplosion(1, 120))),
      http.get('/api/bom/items/:id/standard-cost', () =>
        HttpResponse.json({ itemId: 1, standardCost: 50, currency: 'USD' })
      )
    );

    const originalMatchMedia = window.matchMedia;
    const mockWidth = (maxWidthToMatch: number) => {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes(String(maxWidthToMatch)),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    };

    try {
      // 1. < 1100px (900px): Cancel is inside "More actions" menu, Release stays primary
      mockWidth(1099.95);
      const { unmount } = renderBomPage('/bom');
      await waitFor(() => {
        expect(screen.getByText('WO-202612-0041')).toBeInTheDocument();
      });
      expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Release' })).toBeInTheDocument();
      const moreBtn = screen.getByRole('button', { name: 'More actions' });
      fireEvent.click(moreBtn);
      await waitFor(() => {
        expect(screen.getByRole('menuitem', { name: 'Cancel' })).toBeInTheDocument();
      });
      unmount();

      // 2. <= 600px: renders card list instead of table, Enter opens Drawer
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('1099.95') || query.includes('600px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      renderBomPage('/bom');
      await waitFor(() => {
        expect(screen.getByTestId('work-orders-card-list')).toBeInTheDocument();
      });
      const card = document.querySelector('[data-row-key="41"]') as HTMLElement;
      expect(card).toBeTruthy();
      fireEvent.keyDown(card, { key: 'Enter' });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Close panel' })).toBeInTheDocument();
      });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
