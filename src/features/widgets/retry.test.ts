import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { clearRetry, scheduleRetry } from './retry';

const mockSchedule = jest.fn<(seconds: number) => boolean>(() => true);
let mockNative: { schedule: typeof mockSchedule } | null = { schedule: mockSchedule };
const mockStore = new Map<string, string>();

jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockNative }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStore.set(key, value); },
  removeItem: async (key: string) => { mockStore.delete(key); },
}));

describe('ניסיון חוזר לווידג\'ט', () => {
  beforeEach(() => { jest.clearAllMocks(); mockStore.clear(); mockNative = { schedule: mockSchedule }; });
  afterEach(() => { jest.restoreAllMocks(); });

  it('מתזמן בעוד דקה, עד שלוש פעמים ברצף', async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) results.push(await scheduleRetry('W'));
    expect(results).toEqual([true, true, true, false]);
    expect(mockSchedule.mock.calls).toEqual([[60], [60], [60]]);
  });

  it('הצלחה, או רבע שעה שעברה, מאפסות את הספירה', async () => {
    for (let i = 0; i < 3; i++) await scheduleRetry('W');
    await clearRetry('W');
    expect(await scheduleRetry('W')).toBe(true);
    for (let i = 0; i < 2; i++) await scheduleRetry('W');
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 16 * 60 * 1000);
    expect(await scheduleRetry('W')).toBe(true);
  });

  it('באפליקציה ישנה, בלי הרכיב הנייטיבי, לא קורה כלום', async () => {
    mockNative = null;
    expect(await scheduleRetry('W')).toBe(false);
  });
});
