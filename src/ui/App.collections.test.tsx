import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyVault } from '../domain';
import { saveVault } from '../storage';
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
  beforeEach(async () => {
    await deleteLocalVault();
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
});
