import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { useCloudSync } from '../useCloudSync';
import { SYNC_ENABLED_APP_URL } from '../cloudSync';
import { SyncPanel } from './SyncPanel';

type SyncController = ReturnType<typeof useCloudSync>;

function makeSync(status: SyncController['status'], configured: boolean): SyncController {
  return {
    status,
    configured,
    login: '',
    message: configured ? 'Sign in to load the private GitHub vault on this device.' : 'This device still works locally.',
    error: '',
    device: null,
    remote: null,
    mergeReview: null,
    lastSavedAt: null,
    recoveryAvailable: false,
    updateInProgress: false,
    beginSignIn: vi.fn(),
    checkSignIn: vi.fn(),
    syncNow: vi.fn(),
    disconnect: vi.fn(),
    refreshRemote: vi.fn(),
    getRecoveryCopies: vi.fn().mockResolvedValue([]),
    getCurrentDeviceCopy: vi.fn(),
    getLastConfirmedCopy: vi.fn(),
    setMergeChoice: vi.fn(),
    chooseAllMerge: vi.fn(),
    applyMergeReview: vi.fn(),
  } as unknown as SyncController;
}

afterEach(cleanup);

describe('private sync origin handoff', () => {
  it('explains local-only origin storage and links to the sync-enabled app', () => {
    render(<SyncPanel sync={makeSync('local-only', false)}/>);

    expect(screen.getByText(/each app address keeps a separate device copy/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Open sync-enabled app' });
    expect(link).toHaveAttribute('href', SYNC_ENABLED_APP_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(screen.queryByRole('button', { name: 'Connect with GitHub' })).not.toBeInTheDocument();
  });

  it('shows Connect with GitHub when the sync-enabled origin is configured', () => {
    render(<SyncPanel sync={makeSync('signed-out', true)}/>);

    expect(screen.getByRole('button', { name: 'Connect with GitHub' })).toBeInTheDocument();
    expect(screen.queryByText(/each app address keeps a separate device copy/i)).not.toBeInTheDocument();
  });
});
