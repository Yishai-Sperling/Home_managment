import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mocks = {
  loadShopping: jest.fn<() => Promise<any>>(),
  loadPresence: jest.fn<() => Promise<any>>(),
  readCache: jest.fn<() => Promise<any>>(),
  writeCache: jest.fn<() => Promise<void>>(),
  clearCache: jest.fn<(name?: string) => Promise<void>>(),
};
jest.mock('./data', () => mocks);
const mockLogRefresh = jest.fn<(e: unknown) => Promise<void>>(async () => {});
jest.mock('./log', () => ({ logRefresh: mockLogRefresh }));
const mockScheduleRetry = jest.fn<(widget: string) => Promise<boolean>>(async () => true);
const mockClearRetry = jest.fn<(widget: string) => Promise<void>>(async () => {});
jest.mock('./retry', () => ({ scheduleRetry: mockScheduleRetry, clearRetry: mockClearRetry }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { resolveWidget } = require('./pipeline') as typeof import('./pipeline');

const ok = { state: 'ok', data: { items: [], total: 0 } };

describe('resolveWidget', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocks.readCache.mockResolvedValue(null);
    mocks.writeCache.mockResolvedValue();
    mocks.clearCache.mockResolvedValue();
  });

  it('returns fresh data and caches it', async () => {
    mocks.loadShopping.mockResolvedValue(ok);
    const r = await resolveWidget('ShoppingWidget');
    expect(r.result).toEqual(ok);
    expect(r.at).toBeGreaterThan(0);
    expect(mocks.writeCache).toHaveBeenCalledTimes(1);
  });

  it('retries once after a transient error', async () => {
    mocks.loadShopping.mockResolvedValueOnce({ state: 'error' }).mockResolvedValueOnce(ok);
    const r = await resolveWidget('ShoppingWidget');
    expect(r.result).toEqual(ok);
    expect(mocks.loadShopping).toHaveBeenCalledTimes(2);
  });

  it('falls back to the cached copy (with its own time) when refresh keeps failing', async () => {
    mocks.loadShopping.mockResolvedValue({ state: 'error' });
    mocks.readCache.mockResolvedValue({ at: 1234, result: ok });
    const r = await resolveWidget('ShoppingWidget');
    expect(r).toEqual({ result: ok, at: 1234 });
    expect(mocks.writeCache).not.toHaveBeenCalled();
  });

  it('shows the error when there is nothing cached', async () => {
    mocks.loadPresence.mockResolvedValue({ state: 'error' });
    expect((await resolveWidget('WhoIsHomeWidget')).result).toEqual({ state: 'error' });
  });

  it('clears the cache on a real sign-out', async () => {
    mocks.loadPresence.mockResolvedValue({ state: 'signed-out' });
    mocks.readCache.mockResolvedValue({ at: 1, result: ok });
    expect((await resolveWidget('WhoIsHomeWidget')).result).toEqual({ state: 'signed-out' });
    expect(mocks.clearCache).toHaveBeenCalledWith('WhoIsHomeWidget');
  });

  it('shares one load between simultaneous triggers', async () => {
    mocks.loadShopping.mockResolvedValue(ok);
    await Promise.all([resolveWidget('ShoppingWidget'), resolveWidget('ShoppingWidget'), resolveWidget('ShoppingWidget')]);
    expect(mocks.loadShopping).toHaveBeenCalledTimes(1);
  });

  it('logs the trigger source and outcome', async () => {
    mocks.loadShopping.mockResolvedValue(ok);
    await resolveWidget('ShoppingWidget', 'push');
    expect(mockLogRefresh).toHaveBeenCalledWith({ source: 'push', widget: 'ShoppingWidget', ok: true });
  });

  it('schedules a retry when the refresh fails, even with a cached copy to show', async () => {
    mocks.loadShopping.mockResolvedValue({ state: 'error' });
    mocks.readCache.mockResolvedValue({ at: 1234, result: ok });
    await resolveWidget('ShoppingWidget', 'push');
    expect(mockScheduleRetry).toHaveBeenCalledWith('ShoppingWidget');
    expect(mockLogRefresh).toHaveBeenCalledWith({ source: 'push', widget: 'ShoppingWidget', ok: false, note: 'error, retry scheduled' });
  });

  it('resets the retries after a success, and never retries a sign-out', async () => {
    mocks.loadShopping.mockResolvedValue(ok);
    await resolveWidget('ShoppingWidget');
    expect(mockClearRetry).toHaveBeenCalledWith('ShoppingWidget');
    mocks.loadShopping.mockResolvedValue({ state: 'signed-out' });
    await resolveWidget('ShoppingWidget');
    expect(mockScheduleRetry).not.toHaveBeenCalled();
  });

  it('refetches names only when the app itself asks', async () => {
    mocks.loadPresence.mockResolvedValue(ok);
    await resolveWidget('WhoIsHomeWidget', 'push');
    await resolveWidget('WhoIsHomeWidget', 'open');
    expect(mocks.loadPresence.mock.calls).toEqual([[{ freshNames: false }], [{ freshNames: true }]]);
  });
});
