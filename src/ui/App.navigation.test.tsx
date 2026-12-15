import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addSrgRelease, emptyVault } from '../domain';
import { loadVault, saveVault } from '../storage';
import App from './App';

async function resetDatabase(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('card-vault');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => undefined;
  });
}

describe('persistent primary navigation', () => {
  let srgCardFiveId = '';
  beforeEach(async () => {
    await resetDatabase();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    const vault = emptyVault();
    const setId = 'set:kayou-naruto-nrea02';
    const ownedId = `${setId}:synthetic-owned`;
    const missingId = `${setId}:synthetic-missing`;
    vault.catalog.cards.push(
      { id: ownedId, setId, number: '001', name: 'Synthetic Owned Card' },
      { id: missingId, setId, number: '002', name: 'Synthetic Missing Card' },
    );
    vault.catalog.ownership.push(
      { cardId: ownedId, owned: true, updatedAt: '2026-12-07T00:00:00.000Z' },
      { cardId: missingId, owned: false, updatedAt: '2026-12-07T00:00:00.000Z' },
    );
    const release = addSrgRelease(vault.catalog, { platformId: 'nintendo-switch', releaseNumber: '900', gameTitle: 'Synthetic Holo Game', sourceVerification: 'manual' });
    vault.catalog = release.catalog;
    srgCardFiveId = `${release.set.id}:5`;
    await saveVault(vault);
    vi.stubGlobal('scrollTo', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('does not expose an editable catalog before the saved local vault has loaded', () => {
    const { container } = render(<App/>);
    expect(screen.getByRole('status')).toHaveTextContent('Opening your local vault');
    expect(container.querySelector('.collection-list')).toBeNull();
    expect(screen.queryByRole('button', { name: /Manage sets/ })).not.toBeInTheDocument();
  });

  it('keeps the active set, search, and filter on Top; Home returns to overview without changing ownership', async () => {
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    const header = screen.getByRole('banner', { name: 'Primary navigation' });
    expect(within(header).getByRole('button', { name: 'Home' })).toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: 'Return to top' })).not.toBeInTheDocument();
    expect(within(header).getByRole('button', { name: /Private sync/ })).toBeInTheDocument();
    expect(within(header).getByText('Local')).toBeInTheDocument();
    expect(header).toHaveClass('topbar');

    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Kayou Naruto/ }));
    const checkboxes = await screen.findAllByRole('checkbox', { name: 'Owned' });
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Filters/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Missing' }));
    const search = screen.getByRole('textbox', { name: 'Search cards' });
    fireEvent.change(search, { target: { value: 'Synthetic Missing' } });
    expect(screen.getByRole('article')).toHaveTextContent('Synthetic Missing Card');

    fireEvent.click(within(header).getByRole('button', { name: 'Home' }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    await screen.findByRole('heading', { name: /Your collections/ });
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    const saved = await loadVault();
    expect(saved.catalog.ownership).toEqual(expect.arrayContaining([
      expect.objectContaining({ cardId: 'set:kayou-naruto-nrea02:synthetic-owned', owned: true }),
      expect.objectContaining({ cardId: 'set:kayou-naruto-nrea02:synthetic-missing', owned: false }),
    ]));

    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Kayou Naruto/ }));
    await waitFor(() => expect(screen.getByRole('article')).toHaveTextContent('Synthetic Missing Card'));
    expect(screen.getByRole('textbox', { name: 'Search cards' })).toHaveValue('Synthetic Missing');
  });

  it('keeps the sync dialog interactive and prevents background scrolling until it closes', async () => {
    render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(screen.getByRole('button', { name: /Private sync/ }));
    expect(screen.getByRole('dialog', { name: 'Private sync' })).toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Download current device copy' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog', { name: 'Private sync' })).not.toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('updates Super Rare Games standard and Holo checkboxes independently during navigation', async () => {
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Super Rare Games/ }));
    await screen.findByRole('heading', { name: /Nintendo Switch/ });
    await waitFor(() => expect(container.querySelectorAll('.card-tile').length).toBeGreaterThan(0));
    const cardFive = [...container.querySelectorAll<HTMLElement>('.card-tile')].find((tile) => tile.querySelector('.tile-number')?.getAttribute('aria-label') === 'Number 5');
    expect(cardFive).toBeDefined();
    const owned = within(cardFive as HTMLElement).getByRole('checkbox', { name: 'Owned' });
    const holo = within(cardFive as HTMLElement).getByRole('checkbox', { name: 'Holo' });
    fireEvent.click(holo);
    expect(holo).toBeChecked();
    expect(owned).not.toBeChecked();
    await waitFor(async () => {
      const saved = await loadVault();
      expect(saved.catalog.ownership.find((record) => record.cardId === srgCardFiveId)).toEqual(expect.objectContaining({
        owned: false,
        variantOwnership: { 'variant:super-rare-games:holo': true },
      }));
    });
    fireEvent.click(owned);
    expect(owned).toBeChecked();
    expect(holo).toBeChecked();
    await waitFor(async () => {
      const saved = await loadVault();
      expect(saved.catalog.ownership.find((record) => record.cardId === srgCardFiveId)).toEqual(expect.objectContaining({
        owned: true,
        variantOwnership: { 'variant:super-rare-games:holo': true },
      }));
    });
  });
});
