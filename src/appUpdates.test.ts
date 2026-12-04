import { afterEach, expect, it, vi } from 'vitest';
import { applyAvailableUpdate, canApplyAppUpdate, checkForAppUpdate, dismissAvailableUpdate, getAppUpdateSnapshot, startAppUpdateMonitoring, stopAppUpdateMonitoring } from './appUpdates';

class FakeEventTarget {
  private readonly listeners = new Map<string, Array<(event: Event) => void>>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (!listener) return;
    const callback = typeof listener === 'function' ? listener : (event: Event) => listener.handleEvent(event);
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
    if (!listener) return;
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((callback) => callback !== listener));
  }

  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener(new Event(type));
  }
}

class FakeWorker extends FakeEventTarget {
  readonly postMessage = vi.fn();
  constructor(readonly scriptURL: string, readonly state: ServiceWorkerState = 'installed') { super(); }
}

class FakeRegistration extends FakeEventTarget {
  waiting: ServiceWorker | null = null;
  installing: ServiceWorker | null = null;
  update = vi.fn(async () => {});
  constructor(readonly active: ServiceWorker | null) { super(); }
}

class FakeServiceWorkerContainer extends FakeEventTarget {
  constructor(private readonly registration: ServiceWorkerRegistration) { super(); }
  getRegistration = vi.fn(async () => this.registration);
  register = vi.fn(async () => this.registration);
}

afterEach(() => {
  stopAppUpdateMonitoring();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('blocks update activation until local writes and private sync are idle', () => {
  expect(canApplyAppUpdate(false, false, false)).toBe(false);
  expect(canApplyAppUpdate(true, true, false)).toBe(false);
  expect(canApplyAppUpdate(true, false, true)).toBe(false);
  expect(canApplyAppUpdate(true, false, false)).toBe(true);
});

it('retries after reconnection, discovers a waiting update, defers it, and requests activation explicitly', async () => {
  const workerBase = 'http://localhost/sw.js';
  const active = new FakeWorker(workerBase, 'activated');
  const firstWaiting = new FakeWorker(workerBase, 'installed');
  const registration = new FakeRegistration(active as unknown as ServiceWorker);
  registration.update.mockImplementation(async () => { registration.waiting ??= firstWaiting as unknown as ServiceWorker; });
  const container = new FakeServiceWorkerContainer(registration as unknown as ServiceWorkerRegistration);
  const fakeNavigator = { onLine: false, serviceWorker: container };
  vi.stubGlobal('navigator', fakeNavigator);
  vi.spyOn(window, 'setInterval');

  startAppUpdateMonitoring('/sw.js');
  await vi.waitFor(() => expect(getAppUpdateSnapshot().status).toBe('offline'));
  expect(registration.update).not.toHaveBeenCalled();
  expect(window.setInterval).toHaveBeenCalledWith(expect.any(Function), 60 * 60_000);

  fakeNavigator.onLine = true;
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(getAppUpdateSnapshot().status).toBe('available'));

  dismissAvailableUpdate();
  expect(getAppUpdateSnapshot().noticeDismissed).toBe(true);
  await checkForAppUpdate(true);
  expect(getAppUpdateSnapshot().noticeDismissed).toBe(true);

  registration.waiting = null;
  const checkedAt = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(checkedAt + 6 * 60_000);
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(2));

  const nextWaiting = new FakeWorker(workerBase, 'installed');
  registration.waiting = nextWaiting as unknown as ServiceWorker;
  await checkForAppUpdate(true);
  expect(getAppUpdateSnapshot().noticeDismissed).toBe(false);

  applyAvailableUpdate();
  expect(nextWaiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  expect(getAppUpdateSnapshot().status).toBe('updating');
});
