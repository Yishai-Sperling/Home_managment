import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockNet = { getNetworkStateAsync: jest.fn<() => Promise<{ type?: string; isConnected?: boolean }>>() };
let mockHasModule = true;
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>>();
const mockPresence = jest.fn<() => Promise<{ data: { presence: string } | null }>>();
const mockApply = jest.fn<(houseId: string, status: string) => Promise<void>>();
const mockConfig = jest.fn<() => Promise<unknown>>();
const mockStore = new Map<string, string>();

jest.mock('expo', () => ({ requireOptionalNativeModule: () => (mockHasModule ? mockNet : null) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => { mockStore.set(k, v); },
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args),
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => mockPresence() }) }) }) }),
  },
}));
jest.mock('./task', () => ({ applyAutoPresence: (h: string, s: string) => mockApply(h, s), readConfig: () => mockConfig() }));
jest.mock('./log', () => ({ logGeo: async () => {} }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { checkWifiPresence, learnHomeNetwork, onWifi } = require('./wifi') as typeof import('./wifi');

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockHasModule = true;
  mockNet.getNetworkStateAsync.mockResolvedValue({ type: 'WIFI', isConnected: true });
  mockConfig.mockResolvedValue({ enabled: true, houseId: 'h' });
  mockPresence.mockResolvedValue({ data: { presence: 'away' } });
});

describe('וויי-פיי של הבית', () => {
  it('APK ישן בלי המודול: לא בוויי-פיי ולא פונה לשרת', async () => {
    mockHasModule = false;
    expect(await onWifi()).toBe(false);
    expect(await checkWifiPresence(true)).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it('בסלולר לא לומדים ולא בודקים', async () => {
    mockNet.getNetworkStateAsync.mockResolvedValue({ type: 'CELLULAR', isConnected: true });
    await learnHomeNetwork('h');
    expect(await checkWifiPresence(true)).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it('לומד את הרשת כשבוויי-פיי', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });
    await learnHomeNetwork('h');
    expect(mockRpc).toHaveBeenCalledWith('wifi_home_check', { p_house: 'h', p_learn: true });
  });
  it('ברשת הבית ובסטטוס "בחוץ": מסמן בבית', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });
    expect(await checkWifiPresence(true)).toBe(true);
    expect(mockApply).toHaveBeenCalledWith('h', 'home');
  });
  it('כבר "בבית": לא שולח שוב', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });
    mockPresence.mockResolvedValue({ data: { presence: 'home' } });
    expect(await checkWifiPresence(true)).toBe(true);
    expect(mockApply).not.toHaveBeenCalled();
  });
  it('רשת אחרת: לא משנה כלום', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    expect(await checkWifiPresence(true)).toBe(false);
    expect(mockApply).not.toHaveBeenCalled();
  });
  it('הזיהוי האוטומטי כבוי במכשיר: לא בודק', async () => {
    mockConfig.mockResolvedValue(null);
    expect(await checkWifiPresence(true)).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it('לכל היותר פעם ב-10 דקות, אלא אם מאלצים', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    await checkWifiPresence();
    await checkWifiPresence();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    await checkWifiPresence(true);
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });
  it('הפונקציה עוד לא קיימת בשרת: פשוט אין זיהוי', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.wifi_home_check' } });
    expect(await checkWifiPresence(true)).toBe(false);
    expect(mockApply).not.toHaveBeenCalled();
  });
});
