import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const makeWorkOrders = () => [
  { id: 1, orderNo: 'WO-1', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 0, status: 'Planned', plannedDate: '2026-12-01', notes: '', isFullyIssued: false },
  { id: 2, orderNo: 'WO-2', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 0, status: 'Released', plannedDate: '2026-12-02', notes: '', isFullyIssued: false },
  { id: 3, orderNo: 'WO-3', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 40, status: 'InProgress', plannedDate: '2026-12-03', notes: '', isFullyIssued: false },
  { id: 4, orderNo: 'WO-4', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 40, status: 'InProgress', plannedDate: '2026-12-04', notes: '', isFullyIssued: true },
  { id: 5, orderNo: 'WO-5', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 50, completedQty: 50, status: 'Completed', plannedDate: '2026-12-05', notes: '', isFullyIssued: true },
  { id: 6, orderNo: 'WO-6', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 50, completedQty: 50, status: 'Closed', plannedDate: '2026-12-06', notes: '', isFullyIssued: true },
  { id: 7, orderNo: 'WO-7', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 50, completedQty: 0, status: 'Cancelled', plannedDate: '2026-12-07', notes: '', isFullyIssued: false },
];

const renderBom = async (initialEntries = ['/bom']) => {
  await i18n.changeLanguage('en');
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
        <ToastProvider>
          <ConfirmProvider>
            <MemoryRouter initialEntries={initialEntries}>
              <BomPage />
            </MemoryRouter>
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nextProvider>
  );
};

const setupDefaultBomHandlers = (workOrders = makeWorkOrders()) => {
  server.use(
    http.get('/api/bom/items', () => HttpResponse.json([mockBomItem])),
    http.get('/api/bom/explode/:id', () =>
      HttpResponse.json({
        rootItemCode: 'NX-SPK-PRO',
        rootItemName: 'Nexus Smart Speaker Pro',
        requestedQty: 100,
        standardBatchSize: 50,
        fullBatches: 2,
        tailQty: 0,
        tailRatio: 0,
        totalEstimatedCost: 8316.58,
        tree: {
          level: 0,
          itemId: 1,
          itemCode: 'NX-SPK-PRO',
          itemName: 'Nexus Smart Speaker Pro',
          specification: 'Wi-Fi 6',
          itemType: 'Finished',
          unit: 'PCS',
          requiredQty: 100,
          scrapRatePercent: 0,
          estimatedCost: 8316.58,
          children: [
            { level: 1, itemId: 2, itemCode: 'ENC-ALU-01', itemName: 'Aluminum Shell', specification: '', itemType: 'RawMaterial', unit: 'PCS', requiredQty: 102, scrapRatePercent: 2, estimatedCost: 1000, children: [] },
            { level: 1, itemId: 3, itemCode: 'SPK-DRV-50', itemName: 'Driver', specification: '', itemType: 'RawMaterial', unit: 'SET', requiredQty: 200, scrapRatePercent: 0, estimatedCost: 2000, children: [] },
            { level: 1, itemId: 4, itemCode: 'NX-MOD-AMP', itemName: 'Amp Module', specification: '', itemType: 'SubAssembly', unit: 'PCS', requiredQty: 100, scrapRatePercent: 0, estimatedCost: 3000, children: [] },
          ],
        },
        flattenedMaterials: [],
      })
    ),
    http.get('/api/bom/items/:id/standard-cost', () =>
      HttpResponse.json({ itemId: 1, itemCode: 'NX-SPK-PRO', standardCost: 83.1658 })
    ),
    http.get('/api/bom/work-orders', () => HttpResponse.json(workOrders))
  );
};

describe('BomPage R4a', () => {
  it('renders exactly one primary contained button per active/completed status row and opens drawer via Enter key without role="button" on <tr>', async () => {
    setupDefaultBomHandlers();
    const user = userEvent.setup();
    await renderBom();

    const wo1Text = await screen.findByText('WO-1');
    const row1 = wo1Text.closest('tr')!;
    expect(row1).not.toHaveAttribute('role', 'button');
    expect(row1).toHaveAttribute('tabindex', '0');

    // Check single primary button rule per status row
    const expectedPrimaryCount: Array<[string, number, string | null]> = [
      ['WO-1', 1, 'Release'],
      ['WO-2', 1, 'Issue Materials'],
      ['WO-3', 1, 'Issue Materials'], // InProgress & !isFullyIssued -> Issue is primary
      ['WO-4', 1, 'Complete Receipt'], // InProgress & isFullyIssued -> Complete is primary
      ['WO-5', 1, 'Close Work Order'],
      ['WO-6', 0, null],
      ['WO-7', 0, null],
    ];

    for (const [woNo, count, primaryLabel] of expectedPrimaryCount) {
      const tr = screen.getByText(woNo).closest('tr')!;
      const containedBtns = tr.querySelectorAll('button.MuiButton-contained');
      expect(containedBtns).toHaveLength(count);
      if (primaryLabel) {
        expect(containedBtns[0]).toHaveTextContent(primaryLabel);
      }
    }

    // Space does NOT open drawer; Enter opens drawer
    row1.focus();
    await user.keyboard(' ');
    expect(screen.queryByTestId('wo-detail-drawer')).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    const drawer = await screen.findByTestId('wo-detail-drawer');
    expect(drawer).toHaveTextContent('WO-1');
    expect(drawer.querySelectorAll('button.MuiButton-contained')).toHaveLength(1);
  });

  it('shows per-item material breakdown in issue confirmation and still opens when explode fails', async () => {
    setupDefaultBomHandlers([
      { id: 2, orderNo: 'WO-2', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 0, status: 'Released', plannedDate: '2026-12-02', notes: '', isFullyIssued: false },
    ]);
    const user = userEvent.setup();
    await renderBom();

    await screen.findByText('WO-2');
    const row2 = screen.getByText('WO-2').closest('tr')!;
    await user.click(within(row2).getByRole('button', { name: 'Issue Materials' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('3 material items will be issued:');
    expect(dialog).toHaveTextContent('ENC-ALU-01');
    expect(dialog).toHaveTextContent('102 PCS');
    expect(dialog).toHaveTextContent('SPK-DRV-50');
    expect(dialog).toHaveTextContent('200 SET');
    expect(dialog).toHaveTextContent('move to In Progress');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Now simulate explode failure -> confirmation dialog must still open with fallback note
    server.use(
      http.get('/api/bom/explode/:id', () => HttpResponse.json({ message: 'boom' }, { status: 500 }))
    );

    await user.click(within(row2).getByRole('button', { name: 'Issue Materials' }));
    const fallbackDialog = await screen.findByRole('dialog');
    expect(fallbackDialog).toHaveTextContent('Material breakdown is temporarily unavailable.');
  });

  it('validates integer > 0 for planned quantity and maps backend 400 ProblemDetails to form field', async () => {
    setupDefaultBomHandlers([]);
    const user = userEvent.setup();
    await renderBom();

    await screen.findByText('No work orders yet');
    expect(screen.getByRole('button', { name: 'Create First Work Order' })).toBeInTheDocument();

    const qtyInput = screen.getByLabelText('Planned Quantity');
    await user.clear(qtyInput);
    await user.type(qtyInput, '12.5');
    await user.click(screen.getByRole('button', { name: 'Create Work Order' }));

    expect(await screen.findByText('Planned quantity must be a whole number greater than 0.')).toBeInTheDocument();

    // Backend 400 ProblemDetails maps onto field
    server.use(
      http.post('/api/bom/work-orders', () =>
        HttpResponse.json(
          {
            title: 'One or more validation errors occurred.',
            status: 400,
            errors: { PlannedQty: ['PlannedQty exceeds maximum batch cap.'] },
          },
          { status: 400 }
        )
      )
    );

    await user.clear(qtyInput);
    await user.type(qtyInput, '10');
    await user.click(screen.getByRole('button', { name: 'Create Work Order' }));

    expect(await screen.findByText('PlannedQty exceeds maximum batch cap.')).toBeInTheDocument();
  });

  it('separates filtered-empty state with Clear Filter from true empty state', async () => {
    setupDefaultBomHandlers([
      { id: 1, orderNo: 'WO-1', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 0, status: 'Planned', plannedDate: '2026-12-01', notes: '', isFullyIssued: false },
    ]);
    const user = userEvent.setup();
    await renderBom(['/bom?status=InProgress']);

    expect(await screen.findByText('No matching work orders')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create First Work Order' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear Filter' }));
    expect(await screen.findByText('WO-1')).toBeInTheDocument();
  });

  it('shows 100% issued progress for Completed WO, indeterminate for partial InProgress, and validates partial receipt dialog', async () => {
    setupDefaultBomHandlers([
      { id: 3, orderNo: 'WO-3', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 40, status: 'InProgress', plannedDate: '2026-12-03', notes: '', isFullyIssued: false },
      { id: 4, orderNo: 'WO-4', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 100, completedQty: 40, status: 'InProgress', plannedDate: '2026-12-04', notes: '', isFullyIssued: true },
      { id: 5, orderNo: 'WO-5', bomItemId: 1, itemCode: 'NX-SPK-PRO', itemName: 'Speaker', plannedQty: 50, completedQty: 50, status: 'Completed', plannedDate: '2026-12-05', notes: '', isFullyIssued: true },
    ]);
    const user = userEvent.setup();
    await renderBom(['/bom?wo=5']);

    const drawer = await screen.findByTestId('wo-detail-drawer');
    expect(drawer).toHaveTextContent('All required materials issued');
    expect(within(drawer).getByRole('button', { name: 'Close panel' })).toBeInTheDocument();
    const issueBarCompleted = within(drawer).getByRole('progressbar', { name: /material issue progress for WO-5/i });
    expect(issueBarCompleted).toHaveAttribute('aria-valuenow', '100');

    // Close drawer, open WO-3 (InProgress & !isFullyIssued) -> indeterminate bar (no aria-valuenow)
    await user.click(within(drawer).getByRole('button', { name: 'Close panel' }));
    await user.click(screen.getByText('WO-3').closest('tr')!);
    const drawer3 = await screen.findByTestId('wo-detail-drawer');
    const issueBarPartial = within(drawer3).getByRole('progressbar', { name: /material issue progress for WO-3/i });
    expect(issueBarPartial).not.toHaveAttribute('aria-valuenow');

    // Open Complete Receipt dialog on WO-4 (remaining = 60) -> validate -3 blocked, 10 opens partial confirm
    await user.click(within(drawer3).getByRole('button', { name: 'Close panel' }));
    await user.click(within(screen.getByText('WO-4').closest('tr')!).getByRole('button', { name: 'Complete Receipt' }));

    const receiptInput = await screen.findByLabelText('Receipt Quantity');
    fireEvent.change(receiptInput, { target: { value: '-3' } });
    await user.click(screen.getByRole('button', { name: 'Confirm Receipt' }));

    expect(receiptInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Receipt quantity must be a whole number between 1 and 60.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /receive/i })).not.toBeInTheDocument();

    await user.clear(receiptInput);
    await user.type(receiptInput, '10');
    await user.click(screen.getByRole('button', { name: 'Confirm Receipt' }));

    expect(await screen.findByText('Receive 10 units (WO-4)?')).toBeInTheDocument();
  });
});
