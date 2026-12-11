import { useEffect, useState } from 'react';

export const APP_BUILD_ID = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : 'development';

export type AppUpdateStatus = 'idle' | 'checking' | 'current' | 'available' | 'refresh-required' | 'offline' | 'updating' | 'unsupported' | 'error';
export type AppUpdateSnapshot = { status: AppUpdateStatus; message: string; noticeDismissed: boolean };

export function canApplyAppUpdate(vaultReady: boolean, localSavePending: boolean, privateSyncPending: boolean): boolean {
  return vaultReady && !localSavePending && !privateSyncPending;
}

const initialSnapshot: AppUpdateSnapshot = { status: 'idle', message: '', noticeDismissed: false };
let snapshot = initialSnapshot;
let registration: ServiceWorkerRegistration | null = null;
let scriptUrl = '';
let started = false;
let applyingUpdate = false;
let lastCheckedAt = 0;
let trackedWaitingWorker: ServiceWorker | null = null;
let updateCheck: Promise<void> | null = null;
let applyTimeout = 0;
let monitoringCleanup: () => void = () => {};
const listeners = new Set<() => void>();
const observedWorkers = new WeakSet<ServiceWorker>();

const messages: Record<AppUpdateStatus, string> = {
  idle: 'Updates are checked automatically when you open the app.',
  checking: 'Checking for updates…',
  current: 'This app is up to date.',
  available: 'A newer app build is ready to install.',
  'refresh-required': 'The app page and its active update worker are on different builds. Reload the app when saves and sync are idle.',
  offline: 'You’re offline. The app still works; update checks will resume when you reconnect.',
  updating: 'Applying the update…',
  unsupported: 'App updates are not available in this browser.',
  error: 'Could not check for updates. Try again when you are online.',
};

function publish(status: AppUpdateStatus, noticeDismissed = snapshot.noticeDismissed) {
  snapshot = { status, message: messages[status], noticeDismissed };
  listeners.forEach((listener) => listener());
}

export function getAppUpdateSnapshot(): AppUpdateSnapshot {
  return snapshot;
}

export function subscribeToAppUpdates(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppUpdateSnapshot(): AppUpdateSnapshot {
  const [value, setValue] = useState(snapshot);
  useEffect(() => subscribeToAppUpdates(() => setValue(snapshot)), []);
  return value;
}

function announceWaitingWorker(worker = registration?.waiting) {
  if (!worker || !registration?.active) return false;
  if (trackedWaitingWorker !== worker) {
    trackedWaitingWorker = worker;
    publish('available', false);
  } else if (snapshot.status !== 'available' && snapshot.status !== 'updating') {
    publish('available');
  }
  return true;
}

async function activeWorkerMatchesPageBuild(): Promise<boolean | null> {
  const worker = registration?.active;
  if (!worker || typeof MessageChannel === 'undefined') return null;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => {
      channel.port1.close();
      channel.port2.close();
      resolve(null);
    }, 2000);
    channel.port1.onmessage = (event: MessageEvent<{ buildId?: unknown }>) => {
      window.clearTimeout(timeout);
      channel.port1.close();
      channel.port2.close();
      resolve(typeof event.data?.buildId === 'string' ? event.data.buildId === APP_BUILD_ID : null);
    };
    try {
      worker.postMessage({ type: 'GET_BUILD_ID' }, [channel.port2]);
    } catch {
      window.clearTimeout(timeout);
      channel.port1.close();
      channel.port2.close();
      resolve(null);
    }
  });
}

async function publishConfirmedBuildStatus() {
  const matches = await activeWorkerMatchesPageBuild();
  if (matches === false) publish('refresh-required');
  else if (matches === true) publish('current');
  else publish('error');
}

function observeWorker(worker: ServiceWorker) {
  if (observedWorkers.has(worker)) return;
  observedWorkers.add(worker);
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && registration?.active) announceWaitingWorker(worker);
    // A failed installation is not evidence that the app is current.
    if (worker.state === 'redundant' && registration?.installing === worker) publish('error');
    if (worker.state === 'activated' && registration?.active === worker && !applyingUpdate) {
      trackedWaitingWorker = null;
      void publishConfirmedBuildStatus();
    }
  });
}

function attachRegistration(next: ServiceWorkerRegistration) {
  if (registration === next) return;
  registration = next;
  registration.addEventListener('updatefound', () => {
    const installing = registration?.installing;
    if (installing) observeWorker(installing);
  });
  if (registration.installing) observeWorker(registration.installing);
  if (registration.waiting) observeWorker(registration.waiting);
  announceWaitingWorker(registration.waiting);
}

function onControllerChange() {
  if (!applyingUpdate) return;
  applyingUpdate = false;
  window.clearTimeout(applyTimeout);
  window.location.reload();
}

async function settleInstallingWorker() {
  if (!registration) return;
  if (announceWaitingWorker(registration.waiting)) return;
  const worker = registration.installing;
  if (worker) {
    observeWorker(worker);
    if (worker.state === 'installed' && registration.active) announceWaitingWorker(worker);
    return;
  }
  if (snapshot.status === 'checking') await publishConfirmedBuildStatus();
}

export async function checkForAppUpdate(force = true): Promise<void> {
  if (!('serviceWorker' in navigator)) {
    publish('unsupported');
    return;
  }
  if (!scriptUrl) {
    publish('unsupported');
    return;
  }
  if (registration?.waiting && registration.active) {
    announceWaitingWorker(registration.waiting);
    return;
  }
  if (!navigator.onLine) {
    publish('offline');
    return;
  }
  if (!force && Date.now() - lastCheckedAt < 5 * 60_000) return;
  if (updateCheck) return updateCheck;

  updateCheck = (async () => {
    publish('checking');
    try {
      let currentRegistration = registration;
      if (!currentRegistration) currentRegistration = await navigator.serviceWorker.getRegistration() ?? null;
      if (!currentRegistration) currentRegistration = await navigator.serviceWorker.register(scriptUrl, { updateViaCache: 'none' });
      attachRegistration(currentRegistration);
      lastCheckedAt = Date.now();
      await currentRegistration.update();
      await settleInstallingWorker();
      if (currentRegistration.waiting && currentRegistration.active) announceWaitingWorker(currentRegistration.waiting);
      else if (!currentRegistration.installing && snapshot.status === 'checking') await publishConfirmedBuildStatus();
    } catch {
      publish(navigator.onLine ? 'error' : 'offline');
    }
  })().finally(() => { updateCheck = null; });
  return updateCheck;
}

async function startCheck(): Promise<void> {
  if (!('serviceWorker' in navigator)) {
    publish('unsupported');
    return;
  }
  if (!navigator.onLine) {
    try {
      const existing = await navigator.serviceWorker.getRegistration();
      if (existing) {
        attachRegistration(existing);
        if (existing.waiting && existing.active) {
          announceWaitingWorker(existing.waiting);
          return;
        }
      }
    } catch { /* Offline launch remains usable. */ }
    publish('offline');
    return;
  }
  publish('checking');
  try {
    const currentRegistration = await navigator.serviceWorker.getRegistration();
    if (currentRegistration) {
      attachRegistration(currentRegistration);
      const currentScript = currentRegistration.installing?.scriptURL ?? currentRegistration.waiting?.scriptURL ?? currentRegistration.active?.scriptURL;
      if (currentScript !== new URL(scriptUrl, window.location.href).href) {
        attachRegistration(await navigator.serviceWorker.register(scriptUrl, { updateViaCache: 'none' }));
        lastCheckedAt = Date.now();
      } else {
        lastCheckedAt = Date.now();
        await currentRegistration.update();
      }
    } else {
      attachRegistration(await navigator.serviceWorker.register(scriptUrl, { updateViaCache: 'none' }));
      lastCheckedAt = Date.now();
    }
    await settleInstallingWorker();
    if (registration?.waiting && registration.active) announceWaitingWorker(registration.waiting);
    else if (!registration?.installing && snapshot.status === 'checking') await publishConfirmedBuildStatus();
  } catch {
    publish(navigator.onLine ? 'error' : 'offline');
  }
}

export function startAppUpdateMonitoring(workerScriptUrl: string): void {
  if (started) return;
  started = true;
  scriptUrl = workerScriptUrl;
  if (!('serviceWorker' in navigator)) {
    publish('unsupported');
    return;
  }

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  const checkWhenVisible = () => {
    if (document.visibilityState === 'visible') void checkForAppUpdate(false);
  };
  const checkWhenOnline = () => void checkForAppUpdate(true);
  window.addEventListener('focus', checkWhenVisible);
  document.addEventListener('visibilitychange', checkWhenVisible);
  window.addEventListener('online', checkWhenOnline);
  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') void checkForAppUpdate(false);
  }, 60 * 60_000);
  monitoringCleanup = () => {
    window.removeEventListener('focus', checkWhenVisible);
    document.removeEventListener('visibilitychange', checkWhenVisible);
    window.removeEventListener('online', checkWhenOnline);
    window.clearInterval(interval);
  };

  void startCheck();
}

export function stopAppUpdateMonitoring(): void {
  monitoringCleanup();
  if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  monitoringCleanup = () => {};
  started = false;
  registration = null;
  scriptUrl = '';
  applyingUpdate = false;
  trackedWaitingWorker = null;
  lastCheckedAt = 0;
  publish('idle', false);
}

export function dismissAvailableUpdate(): void {
  if (snapshot.status === 'available') {
    snapshot = { ...snapshot, noticeDismissed: true };
    listeners.forEach((listener) => listener());
  }
}

export function applyAvailableUpdate(): void {
  const waiting = registration?.waiting ?? trackedWaitingWorker;
  if (!waiting || applyingUpdate) return;
  applyingUpdate = true;
  publish('updating', true);
  waiting.postMessage({ type: 'SKIP_WAITING' });
  applyTimeout = window.setTimeout(() => {
    if (!applyingUpdate) return;
    applyingUpdate = false;
    publish('available', false);
  }, 20_000);
}
