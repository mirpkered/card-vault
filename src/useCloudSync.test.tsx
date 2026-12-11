import 'fake-indexeddb/auto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyVault, type VaultData } from './domain';
import { loadVault, saveVault } from './storage';
import { useCloudSync } from './useCloudSync';

const DB_NAME = 'card-vault';
const revision = 'a'.repeat(40);
const commitSha = 'b'.repeat(40);

async function resetDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function makeVault(): VaultData {
  const vault = emptyVault();
  const cardId = 'set:kayou-naruto-nrea02:sync-safety';
  vault.catalog.cards.push({ id: cardId, setId: 'set:kayou-naruto-nrea02', number: 'SYNC', name: 'Sync safety test' });
  vault.catalog.ownership.push({ cardId, owned: false, updatedAt: '2026-12-05T14:00:00.000Z' });
  return vault;
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('private sync recovery behavior', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await resetDatabase();
  });

  it('retains a locally persisted ownership edit when the server returns HTTP 503', async () => {
    const vault = makeVault();
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input);
      if (path === '/api/health') return response({ ok: true, configured: true });
      if (path === '/api/session') return response({ authenticated: true, login: 'test-user', expiresAt: Date.now() + 60_000 });
      if (path === '/api/data' && init?.method !== 'PUT') return response({ exists: true, data: vault, revision, commitSha, updatedAt: vault.updatedAt });
      if (path === '/api/data' && init?.method === 'PUT') return response({ error: 'service_unavailable', message: 'Private sync is unavailable (HTTP 503).' }, 503);
      throw new Error(`Unexpected test request: ${path}`);
    });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const { result } = renderHook(() => {
      const [current, setVault] = useState(vault);
      const sync = useCloudSync(current, setVault, true);
      return { current, setVault, sync };
    });
    await waitFor(() => expect(result.current.sync.status).toBe('synced'));

    const cardId = vault.catalog.cards[0].id;
    act(() => result.current.setVault((current) => ({
      ...current,
      catalog: { ...current.catalog, ownership: current.catalog.ownership.map((item) => item.cardId === cardId ? { ...item, owned: true, updatedAt: '2026-12-05T15:10:00.000Z' } : item) },
    })));

    await waitFor(() => expect(result.current.sync.status).toBe('service-unavailable'), { timeout: 5000 });
    expect(result.current.sync.message).toContain('temporarily unavailable');
    expect(result.current.sync.message).toContain('not yet confirmed on GitHub');
    expect(fetchMock).toHaveBeenCalledWith('/api/data', expect.objectContaining({ method: 'PUT' }));

    const reloaded = await loadVault();
    expect(reloaded.catalog.ownership.find((item) => item.cardId === cardId)?.owned).toBe(true);
  });

  it('rechecks the saved GitHub session when the first service check fails', async () => {
    const vault = makeVault();
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (input) => {
      const path = String(input);
      if (path === '/api/health' && fetchMock.mock.calls.filter(([url]) => String(url) === '/api/health').length === 1) {
        return response({ error: 'service_unavailable' }, 503);
      }
      if (path === '/api/health') return response({ ok: true, configured: true });
      if (path === '/api/session') return response({ authenticated: true, login: 'test-user', expiresAt: Date.now() + 60_000 });
      if (path === '/api/data') return response({ exists: true, data: vault, revision, commitSha, updatedAt: vault.updatedAt });
      throw new Error(`Unexpected test request: ${path}`);
    });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const { result } = renderHook(() => {
      const [current, setVault] = useState(vault);
      const sync = useCloudSync(current, setVault, true);
      return { sync };
    });
    await waitFor(() => expect(result.current.sync.status).toBe('service-unavailable'));

    await act(async () => { await result.current.sync.syncNow(); });

    expect(result.current.sync.status).toBe('synced');
    expect(result.current.sync.login).toBe('test-user');
  });

  it('keeps explicit missing status when an offline reversal is saved before reload', async () => {
    const vault = makeVault();
    const cardId = vault.catalog.cards[0].id;
    const edited = { ...vault, catalog: { ...vault.catalog, ownership: [{ ...vault.catalog.ownership[0], owned: false, updatedAt: '2026-12-05T15:11:00.000Z' }] } };
    await saveVault(edited);
    const reloaded = await loadVault();
    expect(reloaded.catalog.ownership).toContainEqual(expect.objectContaining({ cardId, owned: false }));
  });

  it('uploads a later local edit after an in-flight snapshot without overlapping writes', async () => {
    const vault = makeVault();
    const firstCardId = vault.catalog.cards[0].id;
    const secondCardId = `${vault.catalog.cards[0].setId}:second-sync-safety`;
    vault.catalog.cards.push({ id: secondCardId, setId: vault.catalog.cards[0].setId, number: 'SYNC-2', name: 'Second sync safety test' });
    vault.catalog.ownership.push({ cardId: secondCardId, owned: false, updatedAt: '2026-12-05T14:00:00.000Z' });
    const fetchMock = vi.mocked(fetch);
    let resolveFirstPut: ((value: Response) => void) | undefined;
    const putBodies: VaultData[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const path = String(input);
      if (path === '/api/health') return response({ ok: true, configured: true });
      if (path === '/api/session') return response({ authenticated: true, login: 'test-user', expiresAt: Date.now() + 60_000 });
      if (path === '/api/data' && init?.method !== 'PUT') return response({ exists: true, data: vault, revision, commitSha, updatedAt: vault.updatedAt });
      if (path === '/api/data' && init?.method === 'PUT') {
        const request = JSON.parse(String(init.body)) as { data: VaultData };
        putBodies.push(request.data);
        if (putBodies.length === 1) return await new Promise<Response>((resolve) => { resolveFirstPut = resolve; });
        return response({ exists: true, data: request.data, revision: 'c'.repeat(40), commitSha: 'd'.repeat(40), updatedAt: request.data.updatedAt });
      }
      throw new Error(`Unexpected test request: ${path}`);
    });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    const { result } = renderHook(() => {
      const [current, setVault] = useState(vault);
      const sync = useCloudSync(current, setVault, true);
      return { current, setVault, sync };
    });
    await waitFor(() => expect(result.current.sync.status).toBe('synced'));
    act(() => result.current.setVault((current) => ({
      ...current,
      updatedAt: '2026-12-05T15:12:00.000Z',
      catalog: { ...current.catalog, ownership: current.catalog.ownership.map((item) => item.cardId === firstCardId ? { ...item, owned: true, updatedAt: '2026-12-05T15:12:00.000Z' } : item) },
    })));
    let firstSync!: Promise<void>;
    act(() => { firstSync = result.current.sync.syncNow(); });
    await waitFor(() => expect(putBodies).toHaveLength(1));
    expect(putBodies[0].catalog.ownership.find((item) => item.cardId === firstCardId)?.owned).toBe(true);
    expect(putBodies[0].catalog.ownership.find((item) => item.cardId === secondCardId)?.owned).toBe(false);

    act(() => result.current.setVault((current) => ({
      ...current,
      updatedAt: '2026-12-05T15:13:00.000Z',
      catalog: { ...current.catalog, ownership: current.catalog.ownership.map((item) => item.cardId === secondCardId ? { ...item, owned: true, updatedAt: '2026-12-05T15:13:00.000Z' } : item) },
    })));
    act(() => { void result.current.sync.syncNow(); });
    expect(putBodies).toHaveLength(1);

    await act(async () => {
      resolveFirstPut?.(response({ exists: true, data: putBodies[0], revision: 'e'.repeat(40), commitSha: 'f'.repeat(40), updatedAt: putBodies[0].updatedAt }));
      await firstSync;
    });
    expect(result.current.sync.status).toBe('changes-pending');
    await waitFor(() => expect(putBodies).toHaveLength(2), { timeout: 5000 });
    expect(putBodies[1].catalog.ownership.find((item) => item.cardId === firstCardId)?.owned).toBe(true);
    expect(putBodies[1].catalog.ownership.find((item) => item.cardId === secondCardId)?.owned).toBe(true);
    await waitFor(() => expect(result.current.sync.status).toBe('synced'));
    expect(fetchMock.mock.calls.filter(([input, init]) => String(input) === '/api/data' && init?.method === 'PUT')).toHaveLength(2);
  }, 10000);
});
