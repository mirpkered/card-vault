import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyVault } from '../domain';
import { loadVault, saveVault } from '../storage';
import App from './App';

async function deleteLocalVault(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('card-vault');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('The test vault is still open.'));
  });
}

describe('main collection navigation', () => {
  beforeAll(async () => { await deleteLocalVault(); });

  beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await saveVault(emptyVault());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows each parent collection as a tappable row with its category and progress', async () => {
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });

    const collectionList = container.querySelector('.collection-list');
    expect(collectionList).not.toBeNull();
    const rows = within(collectionList as HTMLElement).getAllByRole('button');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveClass('collection-row');
    expect(rows[0]).toHaveTextContent('CARDS');
    expect(rows[0]).toHaveTextContent('Kayou Naruto');
    expect(rows[0].querySelector('.collection-row-progress')).not.toBeNull();
    expect(within(collectionList as HTMLElement).queryByRole('button', { name: /SNL DVDs/ })).not.toBeInTheDocument();
  });

  it('displays Naruto cards by rarity scheme and keeps PR cards at the bottom', async () => {
    const vault = await loadVault();
    const setId = 'set:kayou-naruto-nrea02';
    vault.catalog.sets.find((set) => set.id === setId)!.rarityScheme = ['CR', 'SSR', 'R', 'PR'];
    const cards = [
      { id: `${setId}:R001`, setId, number: 'NREA02-R-001L1', name: 'Rare card', rarity: 'R' },
      { id: `${setId}:PR001`, setId, number: 'NREA02-PR-001', name: 'Promo card', rarity: 'PR', category: 'Promo' },
      { id: `${setId}:CR001`, setId, number: 'NREA02-CR-001L1', name: 'Common rare card', rarity: 'CR' },
      { id: `${setId}:SSR001`, setId, number: 'NREA02-SSR-001L1', name: 'Super special rare card', rarity: 'SSR' },
    ];
    vault.catalog.cards = cards;
    vault.catalog.ownership = cards.map((card) => ({ cardId: card.id, owned: false, updatedAt: '2026-12-07T00:00:00.000Z' }));
    await saveVault(vault);

    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Kayou Naruto/ }));
    await screen.findByRole('heading', { name: /NREA02/ });
    await waitFor(() => expect(container.querySelectorAll('.card-tile')).toHaveLength(4));
    expect([...container.querySelectorAll('.tile-title')].map((button) => button.textContent)).toEqual([
      'Common rare card', 'Super special rare card', 'Rare card', 'Promo card',
    ]);
  });

  it('persists one selected finish alongside Owned in the local vault', async () => {
    const vault = await loadVault();
    const setId = 'set:kayou-naruto-nrea02';
    const card = { id: `${setId}:finish-test`, setId, number: 'NREA02-R-999', name: 'Finish test card', rarity: 'R' };
    vault.catalog.cards.push(card);
    vault.catalog.variants.push(
      { id: `${card.id}:normal`, cardId: card.id, name: 'Normal', treatment: 'normal', imageUrls: [] },
      { id: `${card.id}:foil`, cardId: card.id, name: 'Foil', treatment: 'foil', imageUrls: [] },
    );
    await saveVault(vault);

    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Kayou Naruto/ }));
    await screen.findByRole('heading', { name: /NREA02/ });
    const tile = await screen.findByRole('article');
    expect(within(tile).getByRole('button', { name: 'Set owned finish to Normal' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(tile).getByRole('checkbox', { name: 'Owned' }));
    await waitFor(async () => {
      const saved = await loadVault();
      expect(saved.catalog.ownership.find((item) => item.cardId === card.id)).toMatchObject({ owned: true, ownedFinish: 'normal' });
    });
    fireEvent.click(within(tile).getByRole('button', { name: 'Set owned finish to Foil' }));

    await waitFor(async () => {
      const saved = await loadVault();
      expect(saved.catalog.ownership.find((item) => item.cardId === card.id)).toMatchObject({ owned: true, ownedFinish: 'foil' });
    });
    expect(within(tile).getByText('Selected finish: Foil')).toBeInTheDocument();
  });
});
