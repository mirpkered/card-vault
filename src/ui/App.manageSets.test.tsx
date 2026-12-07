import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addSrgRelease, emptyVault, validateVault, type Ownership } from '../domain';
import { loadVault, saveVault } from '../storage';
import App from './App';

async function deleteLocalVault(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('card-vault');
    const timeout = window.setTimeout(() => reject(new Error('The test vault remained open while waiting for IndexedDB deletion.')), 3000);
    request.onsuccess = () => { window.clearTimeout(timeout); resolve(); };
    request.onerror = () => { window.clearTimeout(timeout); reject(request.error); };
    // A transient blocked event is expected while an already-finished app
    // transaction releases its connection. Wait for onsuccess so the next
    // test starts with a clean database instead of aborting the request.
    request.onblocked = () => undefined;
  });
}

async function seedManageSetsVault(includeMisc = true) {
  const vault = emptyVault();
  const release = addSrgRelease(vault.catalog, { platformId: 'nintendo-switch', releaseNumber: '001', gameTitle: 'Sample Game', sourceVerification: 'official' });
  const secondRelease = addSrgRelease(release.catalog, { platformId: 'nintendo-switch', releaseNumber: '002', gameTitle: 'Second Sample', sourceVerification: 'official' });
  const switch2Release = addSrgRelease(secondRelease.catalog, { platformId: 'nintendo-switch-2', releaseNumber: '001', gameTitle: 'Switch 2 Sample', sourceVerification: 'official' });
  vault.catalog = switch2Release.catalog;
  vault.catalog.series.push({ id: 'series:cards:hydration-marker', name: 'Hydration Marker', category: 'cards' });
  vault.catalog.sets.push({ id: 'set:cards:hydration-marker:base', seriesId: 'series:cards:hydration-marker', name: 'Base Set', tracked: true });
  if (includeMisc) {
    vault.catalog.series.push({ id: 'series:misc:figures', name: 'Figures', category: 'misc' });
    vault.catalog.sets.push({ id: 'set:misc:figures:wave-one', seriesId: 'series:misc:figures', name: 'Wave One', tracked: true });
  }
  vault.catalog.cards.push(
    { id: 'set:kayou-naruto-nrea02:sample', setId: 'set:kayou-naruto-nrea02', number: '001', name: 'Sample Naruto Card' },
    { id: 'set:media:snl-dvds:collection:season-1', setId: 'set:media:snl-dvds:collection', number: 'Season 1', name: 'Season 1' },
    ...(includeMisc ? [{ id: 'set:misc:figures:wave-one:mario', setId: 'set:misc:figures:wave-one', number: 'Mario', name: 'Mario' }] : []),
  );
  const holoCard = vault.catalog.cards.find((card) => card.setId === release.set.id && card.number === '5');
  expect(holoCard).toBeDefined();
  const ownership: Ownership[] = [
    { cardId: 'set:kayou-naruto-nrea02:sample', owned: true, updatedAt: '2026-12-01T00:00:00.000Z' },
    { cardId: 'set:media:snl-dvds:collection:season-1', owned: true, updatedAt: '2026-12-01T00:00:00.000Z' },
    ...(includeMisc ? [{ cardId: 'set:misc:figures:wave-one:mario', owned: false, updatedAt: '2026-12-01T00:00:00.000Z' }] : []),
    { cardId: holoCard!.id, owned: false, variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: '2026-12-01T00:00:00.000Z' },
  ];
  vault.catalog.ownership = ownership;
  expect(validateVault(vault)).toBe(true);
  await saveVault(vault);
  const saved = await loadVault();
  expect(saved.catalog.series.find((series) => series.id === 'series:misc:figures')?.category).toBe(includeMisc ? 'misc' : undefined);
  expect(saved.catalog.sets.some((set) => set.id === 'set:misc:figures:wave-one')).toBe(includeMisc);
  return ownership;
}

async function openManageSets() {
  fireEvent.click(screen.getByRole('button', { name: 'Manage sets' }));
  return screen.findByRole('dialog', { name: 'Manage sets' });
}

describe('Manage Sets category and collapsible navigation', () => {
  let startingOwnership: Ownership[];

  beforeEach(async () => {
    await deleteLocalVault();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    startingOwnership = await seedManageSetsVault();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('isolates category contents and updates immediately when the category changes', async () => {
    render(<App/>);
    await screen.findAllByRole('button', { name: /Hydration Marker/ }, { timeout: 5000 });
    const dialog = await openManageSets();
    expect(within(dialog).getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Expand Kayou Naruto' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Expand SNL DVDs' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Media' }));
    expect(within(dialog).getByRole('button', { name: 'Expand SNL DVDs' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Expand Kayou Naruto' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Misc' }));
    expect(await within(dialog).findByRole('button', { name: 'Expand Figures' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Expand SNL DVDs' })).not.toBeInTheDocument();
    const search = within(dialog).getByRole('searchbox', { name: 'Search sets' });
    fireEvent.change(search, { target: { value: 'NREA02' } });
    expect(within(dialog).getByText('No misc sets match your search.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Expand Kayou Naruto' })).not.toBeInTheDocument();
  });

  it('drills into individual sets before showing management switches and remembers expansion for the session', async () => {
    render(<App/>);
    await screen.findAllByRole('button', { name: /Hydration Marker/ }, { timeout: 5000 });
    let dialog = await openManageSets();
    const group = within(dialog).getByRole('button', { name: 'Expand Kayou Naruto' });
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(within(dialog).queryByRole('switch', { name: 'Track Kayou Naruto NREA02' })).not.toBeInTheDocument();
    fireEvent.click(group);
    expect(within(dialog).getByRole('button', { name: 'Collapse Kayou Naruto' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(dialog).getByRole('button', { name: 'Expand Kayou Naruto NREA02' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Expand Kayou Naruto NREA03' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Kayou Naruto NREA02' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Kayou Naruto NREA03' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Expand Kayou Naruto NREA02' }));
    expect(within(dialog).getByRole('switch', { name: 'Track Kayou Naruto NREA02' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Kayou Naruto NREA03' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('switch', { name: 'Track Kayou Naruto NREA02' }));
    await waitFor(async () => expect((await loadVault()).catalog.sets.find((set) => set.id === 'set:kayou-naruto-nrea02')?.tracked).toBe(false));
    expect((await loadVault()).catalog.ownership).toEqual(startingOwnership);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
    dialog = await openManageSets();
    expect(within(dialog).getByRole('button', { name: 'Collapse Kayou Naruto' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(dialog).getByRole('button', { name: 'Collapse Kayou Naruto NREA02' })).toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: 'Track Kayou Naruto NREA02' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Kayou Naruto NREA03' })).not.toBeInTheDocument();
    expect((await loadVault()).catalog.ownership).toEqual(startingOwnership);
  });

  it('reveals only immediate hierarchy children and removes all descendants when a parent collapses', async () => {
    render(<App/>);
    await screen.findAllByRole('button', { name: /Hydration Marker/ }, { timeout: 5000 });
    const dialog = await openManageSets();
    const seriesHeading = within(dialog).getByRole('button', { name: 'Expand Super Rare Games' });
    const seriesGroup = seriesHeading.closest('.set-manager-group') as HTMLElement;

    expect(seriesGroup.querySelector('.set-manager-group-content')).toBeNull();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games Nintendo Switch' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games #001 - Sample Game' })).not.toBeInTheDocument();

    fireEvent.click(seriesHeading);
    expect(within(dialog).getByRole('button', { name: 'Expand Super Rare Games Nintendo Switch' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Expand Super Rare Games Nintendo Switch 2' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Expand Super Rare Games #001/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: /Track Super Rare Games/ })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Expand Super Rare Games Nintendo Switch' }));
    expect(within(dialog).getByRole('switch', { name: 'Track Super Rare Games Nintendo Switch' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Expand Super Rare Games #001 - Sample Game' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Expand Super Rare Games #002 - Second Sample' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: /Track Super Rare Games #00/ })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Expand Super Rare Games #001 - Sample Game' }));
    expect(within(dialog).getByRole('switch', { name: 'Track Super Rare Games #001 - Sample Game' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games #002 - Second Sample' })).not.toBeInTheDocument();
    expect(seriesGroup.querySelectorAll('.set-manager-set-heading[aria-expanded="true"]')).toHaveLength(2);

    fireEvent.click(within(dialog).getByRole('switch', { name: 'Track Super Rare Games #001 - Sample Game' }));
    await waitFor(async () => expect((await loadVault()).catalog.sets.find((set) => set.name === 'Sample Game')?.tracked).toBe(false));
    expect((await loadVault()).catalog.ownership).toEqual(startingOwnership);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Collapse Super Rare Games' }));
    expect(seriesGroup.querySelector('.set-manager-group-content')).toBeNull();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games Nintendo Switch' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games #001 - Sample Game' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Collapse Super Rare Games Nintendo Switch' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Expand Super Rare Games' }));
    expect(within(dialog).getByRole('button', { name: 'Collapse Super Rare Games Nintendo Switch' })).toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: 'Track Super Rare Games #001 - Sample Game' })).toBeInTheDocument();
  });

  it('temporarily opens the matching path for search and returns to the collapsed hierarchy when cleared', async () => {
    render(<App/>);
    await screen.findAllByRole('button', { name: /Hydration Marker/ }, { timeout: 5000 });
    const dialog = await openManageSets();
    const search = within(dialog).getByRole('searchbox', { name: 'Search sets' });
    fireEvent.change(search, { target: { value: 'Second Sample' } });

    expect(within(dialog).getByRole('button', { name: 'Collapse Super Rare Games' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Collapse Super Rare Games Nintendo Switch' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Expand Super Rare Games #002 - Second Sample' })).toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: 'Track Super Rare Games Nintendo Switch' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games #002 - Second Sample' })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: '' } });
    expect(within(dialog).getByRole('button', { name: 'Expand Super Rare Games' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games Nintendo Switch' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('switch', { name: 'Track Super Rare Games #002 - Second Sample' })).not.toBeInTheDocument();
  });

  it('limits set creation to the active category and defaults new collections to it', async () => {
    render(<App/>);
    await screen.findAllByRole('button', { name: /Hydration Marker/ }, { timeout: 5000 });
    let dialog = await openManageSets();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Media' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add set or list' }));
    const form = await screen.findByRole('dialog', { name: 'Add a set or list' });
    const collection = within(form).getByLabelText('Collection') as HTMLSelectElement;
    expect([...collection.options].map((option) => option.textContent)).toEqual(['SNL DVDs']);
    fireEvent.change(within(form).getByLabelText('Set or list name'), { target: { value: 'Season 2' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add set or list' }));
    await waitFor(async () => expect((await loadVault()).catalog.sets.some((set) => set.id === 'set:media:snl-dvds:season-2')).toBe(true));
    expect((await loadVault()).catalog.series.find((series) => series.id === 'series:media:snl-dvds')?.category).toBe('media');
    expect((await loadVault()).catalog.ownership).toEqual(startingOwnership);

    fireEvent.click(screen.getByRole('button', { name: 'Manage sets' }));
    dialog = await screen.findByRole('dialog', { name: 'Manage sets' });
    expect(within(dialog).getByRole('button', { name: 'Media' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add collection' }));
    const collectionForm = await screen.findByRole('dialog', { name: 'Start a collection' });
    expect(within(collectionForm).getByLabelText('Category')).toHaveValue('media');
  });

  it('shows a category-specific empty state when no sets are available', async () => {
    await deleteLocalVault();
    startingOwnership = await seedManageSetsVault(false);
    render(<App/>);
    await screen.findAllByRole('button', { name: /Hydration Marker/ }, { timeout: 5000 });
    const dialog = await openManageSets();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Misc' }));
    expect(within(dialog).getByText('No misc sets yet.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Add a misc collection' })).toBeInTheDocument();
  });
});
