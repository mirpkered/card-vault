import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyVault, validateVault } from '../domain';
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

  it('restores backup-only sets and artwork when catalog definitions conflict', async () => {
    const current = await loadVault();
    const existingSet = current.catalog.sets.find(set => set.id === 'set:kayou-naruto-nrea02')!;
    const backup = structuredClone(current);
    backup.catalog.sets.find(set => set.id === existingSet.id)!.name = 'Old Naruto set name';
    const seriesId = 'series:misc:restore-fixture';
    const set = { id: 'set:misc:restore-fixture', seriesId, name: 'Backup-only set', tracked: true };
    const card = { id: set.id + ':1', setId: set.id, number: '1', name: 'Backup-only collectible' };
    const variant = { id: card.id + ':default', cardId: card.id, name: 'Default', imageUrls: [{ url: 'https://example.com/fixture-image.jpg', source: 'user-provided' as const }] };
    const owned = { cardId: card.id, owned: true, updatedAt: '2026-12-07T00:00:00.000Z' };
    backup.catalog.series.push({ id: seriesId, category: 'misc', name: 'Synthetic backup' });
    backup.catalog.sets.push(set);
    backup.catalog.cards.push(card);
    backup.catalog.variants.push(variant);
    backup.catalog.ownership.push(owned);
    expect(validateVault(backup)).toBe(true);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    try {
      const { container } = render(<App/>);
      await screen.findByRole('heading', { name: /Your collections/ });
      const file = new File([''], 'synthetic.json', { type: 'application/json' });
      Object.defineProperty(file, 'text', { value: async () => JSON.stringify(backup) });
      fireEvent.change(container.querySelector('#vault-import-file')!, { target: { files: [file] } });
      await screen.findByText(/Backup restored using this app/);
      expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/differ from this app/));
      await waitFor(async () => {
        const restored = await loadVault();
        expect(restored.catalog.sets.filter(value => value.id === set.id)).toEqual([set]);
        expect(restored.catalog.cards.find(value => value.id === card.id)).toEqual(card);
        expect(restored.catalog.variants.find(value => value.id === variant.id)).toEqual(variant);
        expect(restored.catalog.ownership.find(value => value.cardId === card.id)).toEqual(owned);
        expect(restored.catalog.sets.find(value => value.id === existingSet.id)?.name).toBe(existingSet.name);
        expect(validateVault(restored)).toBe(true);
      });
    } finally {
      confirm.mockRestore();
    }
  });

  it.each([false, true])('automatically displays owner-only SuperChargers photos without touching ownership (saved source: %s)', async (hasSavedSource) => {
    const vault = await loadVault();
    const seriesId = 'series:misc:skylanders';
    const game = 'set:misc:skylanders:superchargers';
    const id = game + ':fixture';
    vault.catalog.series.push({ id: seriesId, category: 'misc', name: 'Skylanders' });
    vault.catalog.sets.push({ id: game, seriesId, name: 'SuperChargers', tracked: true });
    vault.catalog.cards.push({ id, setId: game, number: 'fixture', name: 'Snow-Brite Stormblade (Employee Edition)' });
    const savedPicture = 'https://example.com/unavailable-skylander.png';
    if (hasSavedSource) vault.catalog.variants.push({ id: id + ':default', cardId: id, name: 'Default',
      imageUrls: [{ url: savedPicture, source: 'user-provided' }] });
    await saveVault(vault);
    const picture = 'https://skylanderscharacterlist.com/wp-content/uploads/2020/01/synthetic-figure.png';
    const fetcher = vi.fn(async (path: string) => {
      switch (path) {
        case '/api/health': return Response.json({ ok: true, configured: true });
        case '/api/session': return Response.json({ authenticated: true, login: 'test-owner', expiresAt: Date.now() + 600_000 });
        case '/api/data': return new Promise<Response>(() => {});
        case '/api/personal-catalog-artwork': return Response.json({ format: 'ce-private-superchargers-photos-v1', images: [{ name: 'Snow-Brite Stormblade', url: picture }] });
        default: return Response.json({}, { status: 404 });
      }
    });
    vi.stubGlobal('fetch', fetcher);
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    expect(fetcher.mock.calls.some(([path]) => path === '/api/personal-catalog-artwork')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /^Misc$/i }));
    await act(async () => fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Skylanders/ })));
    const img = await screen.findByRole('img', { name: 'Snow-Brite Stormblade (Employee Edition)' });
    if (hasSavedSource) {
      expect(img).toHaveAttribute('src', savedPicture);
      fireEvent.error(img); // A remote failure gets one cache-busting retry, preserving working saved images.
      fireEvent.error(img);
    }
    expect(img).toHaveAttribute('src', picture);
    expect(within(img.closest('article')!).getByRole('checkbox', { name: 'Owned' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Open .*Snow-Brite Stormblade/ }));
    const detailImage = within(screen.getByRole('dialog')).getByRole('img', { name: 'Snow-Brite Stormblade (Employee Edition)' });
    if (hasSavedSource) {
      expect(detailImage).toHaveAttribute('src', savedPicture);
      fireEvent.error(detailImage);
      fireEvent.error(detailImage);
    }
    expect(detailImage).toHaveAttribute('src', picture);
    const stored = await loadVault();
    expect(stored.catalog.ownership).toEqual(vault.catalog.ownership);
    expect(stored.catalog.variants).toEqual(vault.catalog.variants);
    expect(JSON.stringify(stored)).not.toContain(picture);
    expect(localStorage.getItem('ce-personal-superchargers-photos-v1')).toBeNull();
  });

  it('opens existing nested Skylanders categories without moving catalog rows', async () => {
    const vault = await loadVault();
    const seriesId = 'series:misc:skylanders';
    const game = 'set:misc:skylanders:superchargers';
    const next = 'set:misc:skylanders:imaginators';
    const vehicle = game + ':vehicles';
    const hidden = game + ':hidden';
    const crystal = next + ':crystals';
    vault.catalog.series.push({ id: seriesId, category: 'misc', name: 'Skylanders' });
    vault.catalog.sets.push({ id: game, seriesId, name: 'SuperChargers', tracked: true }, { id: next, seriesId, name: 'Imaginators', tracked: true }, { id: vehicle, seriesId, name: 'Vehicles', parentSetId: game, tracked: true }, { id: hidden, seriesId, name: 'Hidden', parentSetId: game, tracked: false }, { id: crystal, seriesId, name: 'Crystals', parentSetId: next, tracked: true });
    const records = [
      { id: 'fixture:vehicle', setId: vehicle, number: '1', name: 'Vehicle fixture' },
      { id: 'fixture:unclassified', setId: game, number: '2', name: 'Unclassified fixture' },
      { id: 'fixture:hidden', setId: hidden, number: '3', name: 'Hidden fixture' },
      { id: 'fixture:crystal', setId: crystal, number: '4', name: 'Crystal fixture' },
    ];
    vault.catalog.cards.push(...records);
    const owned = { cardId: records[0].id, owned: true, updatedAt: '2026-12-07T00:00:00.000Z' };
    vault.catalog.ownership.push(owned);
    await saveVault(vault);
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(screen.getByRole('button', { name: /^Misc$/i }));
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Skylanders/ }));
    const gamePicker = await screen.findByRole('combobox', { name: 'Select Skylanders game' });
    fireEvent.change(gamePicker, { target: { value: game } });
    const categoryPicker = screen.getByRole('combobox', { name: 'Select Skylanders category' });
    expect(categoryPicker).toHaveValue('');
    expect(within(categoryPicker).queryByRole('option', { name: 'Hidden' })).not.toBeInTheDocument();
    expect(screen.getByText('Unclassified fixture')).toBeInTheDocument();
    expect(screen.queryByText('Hidden fixture')).not.toBeInTheDocument();
    fireEvent.change(categoryPicker, { target: { value: vehicle } });
    expect(screen.queryByText('Unclassified fixture')).not.toBeInTheDocument();
    expect(screen.getByText('Vehicle fixture')).toBeInTheDocument();
    expect(within(screen.getByText('Vehicle fixture').closest('article')!).getByRole('checkbox', { name: 'Owned' })).toBeChecked();
    fireEvent.change(gamePicker, { target: { value: next } });
    expect(screen.getByRole('combobox', { name: 'Select Skylanders category' })).toHaveValue('');
    expect(screen.getByText('Crystal fixture')).toBeInTheDocument();
    expect(screen.queryByText('Vehicle fixture')).not.toBeInTheDocument();
    const persisted = await loadVault();
    for (const record of records) expect(persisted.catalog.cards.find(card => card.id === record.id)).toEqual(record);
    expect(persisted.catalog.ownership.find(row => row.cardId === owned.cardId)).toEqual(owned);
  });

  it('fills an existing empty SuperChargers set without creating ownership records', async () => {
    const vault = await loadVault();
    const seriesId = 'series:misc:skylanders';
    const game = { id: seriesId + ':my-existing-game', name: 'SuperChargers', seriesId, tracked: true };
    vault.catalog.series.push({ id: seriesId, category: 'misc', name: 'Skylanders' });
    vault.catalog.sets.push(game);
    await saveVault(vault);
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(screen.getByRole('button', { name: /^Misc$/i }));
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Skylanders/ }));
    const picker = await screen.findByRole('combobox', { name: 'Select Skylanders category' });
    expect(within(picker).getAllByRole('option').map(option => option.textContent)).toEqual(['All categories', 'Figures', 'Variants', 'Vehicles', 'Trophies']);
    fireEvent.change(picker, { target: { value: game.id + ':superchargers-vehicles' } });
    expect(screen.getByText('Dark Hot Streak')).toBeInTheDocument();
    expect(screen.queryByText('Deep Dive Gill Grunt')).not.toBeInTheDocument();
    await waitFor(async () => {
      const saved = await loadVault();
      expect(saved.catalog.sets.filter(set => set.id === game.id)).toEqual([game]);
      expect(saved.catalog.cards.filter(card => card.setId.startsWith(game.id + ':'))).toHaveLength(78);
      expect(saved.catalog.ownership).toEqual(vault.catalog.ownership);
      expect(validateVault(saved)).toBe(true);
    });
  });

  it('shows a divider exactly between the existing chase vehicles and trophies in every view', async () => {
    const vault = await loadVault();
    const seriesId = 'series:misc:skylanders';
    const gameId = 'set:misc:my-superchargers';
    vault.catalog.series.push({ id: seriesId, category: 'misc', name: 'Skylanders' });
    vault.catalog.sets.push({ id: gameId, name: 'SuperChargers', seriesId, tracked: true });
    const originals = [
      { id: 'legacy:patina', setId: gameId, number: 'one', name: 'Patina Shield Striker', category: 'Chase Vehicle Variant' },
      { id: 'legacy:trophy', setId: gameId, number: 'two', name: 'Kaos Trophy', category: 'Magic Item' },
    ];
    vault.catalog.cards.push(...originals);
    await saveVault(vault);
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(screen.getByRole('button', { name: /^Misc$/i }));
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Skylanders/ }));
    await screen.findByRole('combobox', { name: 'Select Skylanders category' });
    for (const view of ['gallery', 'list', 'checklist']) {
      fireEvent.click(screen.getByRole('button', { name: view + ' view' }));
      const patina = screen.getByText('Patina Shield Striker').closest('article');
      const trophy = screen.getByText('Kaos Trophy').closest('article');
      const divider = trophy?.previousElementSibling;
      expect(divider?.tagName).toBe('H3');
      expect(divider).toHaveTextContent('Trophies');
      expect(divider?.previousElementSibling).toBe(patina);
      expect(patina?.previousElementSibling).toHaveTextContent('Chase Vehicle Variants');
    }
    fireEvent.change(screen.getByRole('textbox', { name: 'Search items' }), { target: { value: 'Kaos Trophy' } });
    expect(screen.queryByRole('heading', { name: /Chase Vehicle Variants/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Trophies/ })).toBeInTheDocument();
    const saved = await loadVault();
    expect(saved.catalog.cards.filter(card => card.id.startsWith('legacy:'))).toEqual(originals);
    expect(saved.catalog.ownership).toEqual(vault.catalog.ownership);
  });

  it('shows type dividers in generic legacy imports without adding any checklist rows', async () => {
    const vault = await loadVault();
    const seriesId = 'series:misc:toys-legacy';
    const gameId = 'set:misc:legacy-collection';
    vault.catalog.series.push({ id: seriesId, category: 'misc', name: 'Toys to Life' });
    vault.catalog.sets.push({ id: gameId, name: 'My imports', seriesId, tracked: true });
    const originals = [
      { id: 'legacy:burn', setId: gameId, number: 'one', name: 'Patina Burn-Cycle', category: 'Chase Vehicle Variant' },
      { id: 'legacy:shield', setId: gameId, number: 'two', name: 'Patina Shield Striker', category: 'Chase Vehicle Variant' },
      { id: 'legacy:kaos', setId: gameId, number: 'three', name: 'Kaos Trophy', category: 'Magic Item' },
      { id: 'legacy:land', setId: gameId, number: 'four', name: 'Land Trophy', category: 'Magic Item' },
    ];
    vault.catalog.cards.push(...originals);
    await saveVault(vault);
    const { container } = render(<App/>);
    await screen.findByRole('heading', { name: /Your collections/ });
    fireEvent.click(screen.getByRole('button', { name: /^Misc$/i }));
    fireEvent.click(within(container.querySelector('.collection-list') as HTMLElement).getByRole('button', { name: /Toys to Life/ }));
    fireEvent.click(screen.getByRole('button', { name: 'list view' }));
    const chase = screen.getByRole('heading', { name: /Chase Vehicle Variants 2 items/ });
    const trophies = screen.getByRole('heading', { name: /Trophies 2 items/ });
    expect(chase.nextElementSibling).toHaveTextContent('Patina Burn-Cycle');
    expect(trophies.previousElementSibling).toHaveTextContent('Patina Shield Striker');
    expect(trophies.nextElementSibling).toHaveTextContent('Kaos Trophy');
    const photoUrl = 'https://skylanderscharacterlist.com/wp-content/uploads/2015/11/SyntheticFixture.png';
    const photoPack = JSON.stringify({format: 'ce-private-superchargers-photos-v1', images: [{name: 'Patina Shield Striker', url: photoUrl}]});
    const photoFile = new File([photoPack], 'photos.json', {type:'application/json'});
    Object.defineProperty(photoFile, 'text', {value: async () => photoPack});
    fireEvent.click(screen.getByRole('button', {name: 'Settings'}));
    fireEvent.change(screen.getByLabelText('Load SuperChargers photo pack', {selector: 'input'}), {target: {files: [photoFile]}});
    expect(await screen.findByText('1 photo references loaded on this device.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Close dialog'}));
    const shield = screen.getByRole('button', {name: 'Open item: Patina Shield Striker'});
    expect(within(shield).getByRole('img')).toHaveAttribute('src', photoUrl);
    fireEvent.click(shield);
    expect(within(screen.getByRole('dialog')).getByRole('img', {name: 'Patina Shield Striker'})).toHaveAttribute('src', photoUrl);
    fireEvent.click(screen.getByRole('button', {name: 'Close item detail'}));
    fireEvent.click(screen.getByRole('button', {name: 'Settings'}));
    fireEvent.click(screen.getByRole('button', {name: 'Remove photo pack from this device'}));
    fireEvent.click(screen.getByRole('button', {name: 'Close dialog'}));
    expect(within(shield).queryByRole('img', {name: 'Patina Shield Striker'})).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Search items' }), { target: { value: 'Kaos Trophy' } });
    expect(screen.getByRole('heading', { name: /Trophies 1 item/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Chase Vehicle Variants/ })).not.toBeInTheDocument();
    const saved = await loadVault();
    expect(saved.catalog.cards.filter(card => card.setId === gameId)).toEqual(originals);
    expect(saved.catalog.ownership).toEqual(vault.catalog.ownership);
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
