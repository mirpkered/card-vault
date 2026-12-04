import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addSrgRelease, compareSrgWorkbook, emptyVault, SRG_SERIES_ID, type Ownership, validateCatalog } from '../domain';
import { loadVault, saveVault } from '../storage';
import App from './App';

function deleteLocalVault(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('card-vault');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The test vault is still open.'));
  });
}

async function seedWorkbookConflict() {
  const vault = emptyVault();
  const added = addSrgRelease(vault.catalog, { platformId: 'nintendo-switch', releaseNumber: '001', gameTitle: 'Example Release', sourceVerification: 'official' });
  const setId = added.set.id;
  const cards = added.catalog.cards.filter((card) => card.setId === setId);
  const catalog = {
    ...added.catalog,
    sets: added.catalog.sets.map((set) => set.id === setId ? { ...set, sourceRow: 3, sourceCompletionIndicator: 'complete' as const } : set),
    cards: added.catalog.cards.map((card) => card.setId === setId ? { ...card, releaseSourceRow: 3, releaseSourceCompletionIndicator: 'complete' as const } : card),
    ownership: cards.filter((card) => card.number !== 'Title').map<Ownership>((card) => ({ cardId: card.id, owned: true, updatedAt: '2026-12-04T12:00:00.000Z' })),
  };
  expect(validateCatalog(catalog)).toEqual([]);
  await saveVault({ ...vault, catalog });
}

describe('Super Rare Games workbook reconciliation UI', () => {
  beforeEach(async () => {
    await deleteLocalVault();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await seedWorkbookConflict();
  });

  afterEach(async () => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('supports mobile review, direct card navigation, dismissal, and persistence without changing ownership', async () => {
    const preloaded = await loadVault();
    expect(compareSrgWorkbook(preloaded.catalog, preloaded.catalog.ownership).actionableDiscrepancies).toHaveLength(1);
    render(<App/>);
    fireEvent.click((await screen.findAllByRole('button', { name: /Super Rare Games/ }))[0]);
    fireEvent.change(screen.getByRole('combobox', { name: 'Select Super Rare Games release' }), { target: { value: 'set:srg-switch:nintendo-switch:tc-001:example-release' } });
    expect(await screen.findByText('Workbook review')).toBeInTheDocument();
    expect(screen.getByText(/5 of 6 owned/)).toBeInTheDocument();
    await waitFor(async () => expect((await loadVault()).srgWorkbookReviewDecisions?.[0].status).toBe('noticed'));
    await waitFor(async () => expect((await loadVault()).srgWorkbookReviewDecisions?.[0].status).toBe('noticed'));

    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    let dialog = screen.getByRole('dialog', { name: 'Workbook comparison' });
    expect(within(dialog).getByText(/Actionable discrepancies/)).toHaveTextContent('1');
    expect(within(dialog).getByText('Title Card · not marked Owned')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Open card' }));
    const detailDialog = document.querySelector('.detail-modal') as HTMLElement;
    expect(within(detailDialog).getByRole('checkbox', { name: 'Owned' })).not.toBeChecked();
    fireEvent.click(within(detailDialog).getByRole('button', { name: 'Close card detail' }));

    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    dialog = screen.getByRole('dialog', { name: 'Workbook comparison' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark reviewed' }));
    await waitFor(() => expect(within(dialog).getByText(/Actionable discrepancies/)).toHaveTextContent('0'));
    expect(within(dialog).getByText('Resolved discrepancies')).toHaveTextContent('1');

    const saved = await loadVault();
    const title = saved.catalog.cards.find((card) => card.setId.startsWith('set:srg-switch:nintendo-switch:tc-001:') && card.number === 'Title');
    expect(title).toBeDefined();
    expect(saved.catalog.ownership.find((record) => record.cardId === title?.id)?.owned ?? false).toBe(false);
    expect(saved.srgWorkbookReviewDecisions).toHaveLength(1);
    expect(saved.srgWorkbookReviewDecisions?.[0].status).toBe('reviewed');
    expect(saved.catalog.sets.find((set) => set.seriesId === SRG_SERIES_ID && set.name === 'Example Release')?.sourceRow).toBe(3);
  });
});
