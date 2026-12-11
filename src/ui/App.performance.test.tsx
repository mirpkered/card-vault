import 'fake-indexeddb/auto';
import { Profiler, type ProfilerOnRenderCallback } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyVault, getCardsInSet, validateVault } from '../domain';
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

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))] ?? 0;
}

describe('large-catalog local ownership responsiveness', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    const vault = emptyVault();
    const setId = 'set:kayou-naruto-nrea02';
    vault.catalog.cards.push(...Array.from({ length: 1500 }, (_, index) => ({
      id: `${setId}:synthetic-${index + 1}`,
      setId,
      number: String(index + 1),
      name: `Synthetic card ${index + 1}`,
    })));
    expect(validateVault(vault)).toBe(true);
    expect(getCardsInSet(vault.catalog, setId, true)).toHaveLength(1500);
    await saveVault(vault);
    expect((await loadVault()).catalog.cards).toHaveLength(1500);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps 50 rapid checkbox edits responsive and persists the complete local snapshot', async () => {
    const commits: number[] = [];
    const onRender: ProfilerOnRenderCallback = (_id, phase, actualDuration) => {
      if (phase === 'update') commits.push(actualDuration);
    };
    const { container } = render(<Profiler id="app" onRender={onRender}><App/></Profiler>);
    await screen.findByRole('heading', { name: /Your collections/ });
    const collectionList = container.querySelector('.collection-list');
    expect(collectionList).not.toBeNull();
    fireEvent.click(within(collectionList as HTMLElement).getByRole('button', { name: /Kayou Naruto/ }));
    await screen.findByRole('heading', { name: /NREA02/ });
    await waitFor(() => expect(container.querySelector('.card-grid')).not.toBeNull());
    const grid = container.querySelector('.card-grid');
    expect(grid).not.toBeNull();
    const checkboxes = within(grid as HTMLElement).getAllByRole('checkbox', { name: 'Owned' });
    expect(checkboxes).toHaveLength(1500);
    commits.length = 0;

    const responseTimes: number[] = [];
    for (let index = 0; index < 50; index += 1) {
      const startedAt = performance.now();
      fireEvent.click(checkboxes[index]);
      expect(checkboxes[index]).toBeChecked();
      responseTimes.push(performance.now() - startedAt);
    }

    const persistenceStartedAt = performance.now();
    await waitFor(async () => {
      const saved = await loadVault();
      expect(saved.catalog.ownership.filter((record) => record.owned)).toHaveLength(50);
    }, { timeout: 10000 });
    const persistenceMs = performance.now() - persistenceStartedAt;
    const metrics = container.querySelectorAll('.metric strong');
    expect(metrics[1]).toHaveTextContent('50');
    console.log(`SYNTHETIC_1500_CARD_50_TAPS_JSDOM_RESPONSE_P50_P95_MS=${percentile(responseTimes, 0.5).toFixed(2)},${percentile(responseTimes, 0.95).toFixed(2)}`);
    console.log(`SYNTHETIC_1500_CARD_REACT_COMMIT_P50_P95_MAX_MS=${percentile(commits, 0.5).toFixed(2)},${percentile(commits, 0.95).toFixed(2)},${Math.max(...commits).toFixed(2)}`);
    console.log(`SYNTHETIC_1500_CARD_LOCAL_PERSIST_AFTER_50_TAPS_MS=${persistenceMs.toFixed(2)}`);
  }, 30000);
});
