import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { BomTreeTable } from '../components/bom/BomTreeTable';
import type { BomTreeNode } from '../types/portal';

const buildDuplicateBranchTree = (): BomTreeNode => ({
  itemId: 1,
  itemCode: 'NX-TOP',
  itemName: 'Top Assembly',
  specification: 'Rev A',
  itemType: 'Finished',
  unit: 'PCS',
  quantityPerBatch: 1,
  scrapRatePercent: 0,
  requiredQty: 10,
  estimatedCost: 500,
  level: 0,
  children: [
    {
      itemId: 10,
      itemCode: 'SA-A',
      itemName: 'Sub Assembly Alpha',
      specification: 'Board A',
      itemType: 'SubAssembly',
      unit: 'PCS',
      quantityPerBatch: 1,
      scrapRatePercent: 0,
      requiredQty: 10,
      estimatedCost: 200,
      level: 1,
      children: [
        {
          itemId: 99,
          itemCode: 'CAP-470UF',
          itemName: 'Polymer Capacitor',
          specification: '470uF',
          itemType: 'RawMaterial',
          unit: 'PCS',
          quantityPerBatch: 2,
          scrapRatePercent: 0,
          requiredQty: 20,
          estimatedCost: 20,
          level: 2,
          children: [],
        },
      ],
    },
    {
      itemId: 20,
      itemCode: 'SA-B',
      itemName: 'Sub Assembly Beta',
      specification: 'Board B',
      itemType: 'SubAssembly',
      unit: 'PCS',
      quantityPerBatch: 1,
      scrapRatePercent: 0,
      requiredQty: 10,
      estimatedCost: 250,
      level: 1,
      children: [
        {
          itemId: 99,
          itemCode: 'CAP-470UF',
          itemName: 'Polymer Capacitor',
          specification: '470uF',
          itemType: 'RawMaterial',
          unit: 'PCS',
          quantityPerBatch: 4,
          scrapRatePercent: 0,
          requiredQty: 40,
          estimatedCost: 40,
          level: 2,
          children: [],
        },
      ],
    },
  ],
});

const Harness: React.FC<{ root: BomTreeNode }> = ({ root }) => {
  const [search, setSearch] = useState('');
  const theme = createNexusTheme({ density: 'compact', locale: 'en' });
  return (
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={theme}>
        <BomTreeTable root={root} searchQuery={search} onSearchQueryChange={setSearch} />
      </ThemeProvider>
    </I18nextProvider>
  );
};

describe('BomTreeTable', () => {
  it('handles duplicate itemId across branches independently for collapse, search highlight, and restore', async () => {
    await i18n.changeLanguage('en');
    render(<Harness root={buildDuplicateBranchTree()} />);

    // Both CAP-470UF instances exist initially under distinct paths
    const capRowsInitial = screen
      .getAllByRole('row')
      .filter((r) => r.getAttribute('data-node-path')?.endsWith('-99'));
    expect(capRowsInitial).toHaveLength(2);
    expect(capRowsInitial[0].getAttribute('data-node-path')).not.toBe(
      capRowsInitial[1].getAttribute('data-node-path')
    );

    // Collapse SA-A only -> SA-B's CAP-470UF remains visible
    const saARow = screen
      .getAllByRole('row')
      .find((r) => r.getAttribute('data-node-path')?.endsWith('-10'))!;
    saARow.focus();
    fireEvent.keyDown(saARow, { key: 'ArrowLeft' });
    expect(saARow.getAttribute('aria-expanded')).toBe('false');

    const capRowsAfterCollapse = screen
      .getAllByRole('row')
      .filter((r) => r.getAttribute('data-node-path')?.endsWith('-99'));
    expect(capRowsAfterCollapse).toHaveLength(1);

    // Search "CAP-470UF" -> auto-expands SA-A, highlights BOTH with <mark>, shows "2 matches"
    const searchInput = screen.getByPlaceholderText('Search item code or name');
    fireEvent.change(searchInput, { target: { value: 'CAP-470UF' } });

    expect(screen.getByTestId('bom-tree-match-count')).toHaveTextContent('2 matches');
    const marks = document.querySelectorAll('mark');
    expect(marks.length).toBe(2);
    const capRowsDuringSearch = screen
      .getAllByRole('row')
      .filter((r) => r.getAttribute('data-node-path')?.endsWith('-99'));
    expect(capRowsDuringSearch).toHaveLength(2);

    // Clear search -> restores SA-A collapsed state
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(saARow.getAttribute('aria-expanded')).toBe('false');
    const capRowsRestored = screen
      .getAllByRole('row')
      .filter((r) => r.getAttribute('data-node-path')?.endsWith('-99'));
    expect(capRowsRestored).toHaveLength(1);
  });

  it('implements WAI-ARIA treegrid attributes, roving tabindex, and APG keyboard navigation', async () => {
    await i18n.changeLanguage('en');
    render(<Harness root={buildDuplicateBranchTree()} />);

    const grid = screen.getByRole('treegrid');
    expect(grid).toBeInTheDocument();

    const dataRows = screen
      .getAllByRole('row')
      .filter((r) => r.hasAttribute('data-node-path'));

    // Roving tabindex: exactly one row has tabIndex=0
    const tabbable = dataRows.filter((r) => r.tabIndex === 0);
    expect(tabbable).toHaveLength(1);

    // Sibling-scoped aria-posinset & aria-setsize
    const saARow = dataRows.find((r) => r.getAttribute('data-node-path')?.endsWith('-10'))!;
    const saBRow = dataRows.find((r) => r.getAttribute('data-node-path')?.endsWith('-20'))!;
    expect(saARow.getAttribute('aria-level')).toBe('2');
    expect(saARow.getAttribute('aria-posinset')).toBe('1');
    expect(saARow.getAttribute('aria-setsize')).toBe('2');
    expect(saBRow.getAttribute('aria-posinset')).toBe('2');
    expect(saBRow.getAttribute('aria-setsize')).toBe('2');

    // Root -> ArrowDown -> SA-A
    const rootRow = dataRows[0];
    rootRow.focus();
    fireEvent.keyDown(rootRow, { key: 'ArrowDown' });
    expect(saARow.tabIndex).toBe(0);

    // ArrowLeft on expanded SA-A collapses it and keeps focus on SA-A
    fireEvent.keyDown(saARow, { key: 'ArrowLeft' });
    expect(saARow.getAttribute('aria-expanded')).toBe('false');
    expect(saARow.tabIndex).toBe(0);

    // ArrowRight on collapsed SA-A expands it and keeps focus on SA-A
    fireEvent.keyDown(saARow, { key: 'ArrowRight' });
    expect(saARow.getAttribute('aria-expanded')).toBe('true');
    expect(saARow.tabIndex).toBe(0);

    // ArrowRight on already-expanded SA-A moves focus to its first child (CAP-470UF)
    fireEvent.keyDown(saARow, { key: 'ArrowRight' });
    const firstChild = screen
      .getAllByRole('row')
      .find((r) => r.getAttribute('data-node-path') === `${saARow.getAttribute('data-node-path')}/0-99`)!;
    expect(firstChild.tabIndex).toBe(0);

    // ArrowLeft on leaf moves focus back to parent SA-A
    fireEvent.keyDown(firstChild, { key: 'ArrowLeft' });
    expect(saARow.tabIndex).toBe(0);

    // End -> last visible row, Home -> root row
    fireEvent.keyDown(saARow, { key: 'End' });
    const visibleAfterEnd = screen
      .getAllByRole('row')
      .filter((r) => r.hasAttribute('data-node-path'));
    expect(visibleAfterEnd[visibleAfterEnd.length - 1].tabIndex).toBe(0);

    fireEvent.keyDown(visibleAfterEnd[visibleAfterEnd.length - 1], { key: 'Home' });
    expect(rootRow.tabIndex).toBe(0);
  });
});
