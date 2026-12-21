import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { loadPresence, loadShopping } from './data';
import { resolveWidget } from './pipeline';

const mockProfile = jest.fn<() => Promise<unknown>>();
const mockMembers = jest.fn<() => Promise<unknown>>();
const mockNames = jest.fn<() => Promise<unknown>>();
const mockStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getAllKeys: async () => [],
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStore.set(key, value); },
  removeItem: async (key: string) => { mockStore.delete(key); },
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
    from: (table: string) => ({
      select: () => ({
        // profiles: eq().maybeSingle() לפרופיל שלי, in() לשמות. house_members: eq().order()
        eq: () => (table === 'house_members' ? { order: () => mockMembers() } : { maybeSingle: () => mockProfile() }),
        in: () => mockNames(),
      }),
    }),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
});

describe('הקשר הבית בווידג\'ט', () => {
  it('שגיאה בקריאת הפרופיל אינה "לא הצטרפת לבית"', async () => {
    mockProfile.mockResolvedValue({ data: null, error: { message: 'JWT expired' } });
    expect(await loadPresence()).toEqual({ state: 'error' });
    expect(await loadShopping()).toEqual({ state: 'error' });
  });

  it('תשובה ריקה (בלי שורת פרופיל, למשל בלי טוקן תקף) אינה "לא הצטרפת לבית"', async () => {
    mockProfile.mockResolvedValue({ data: null, error: null });
    expect(await loadPresence()).toEqual({ state: 'error' });
  });

  it('פרופיל בלי בית נוכחי הוא no-house', async () => {
    mockProfile.mockResolvedValue({ data: { current_house_id: null }, error: null });
    expect(await loadPresence()).toEqual({ state: 'no-house' });
  });
});

describe('שמות הדיירים בווידג\'ט "מי בבית"', () => {
  const members = [{ user_id: 'a', presence: 'home' }, { user_id: 'b', presence: 'away' }];
  const profiles = [{ id: 'a', full_name: 'דנה כהן' }, { id: 'b', full_name: 'יוסי לוי' }];
  const failures = [
    ['שגיאה (הבקשה לא הגיעה לשרת)', { data: null, error: { message: 'TypeError: Network request failed' } }],
    ['תשובה ריקה', { data: [], error: null }],
    ['תשובה חלקית', { data: [profiles[0]], error: null }],
  ] as const;

  beforeEach(() => {
    mockProfile.mockResolvedValue({ data: { current_house_id: 'h' }, error: null });
    mockMembers.mockResolvedValue({ data: members, error: null });
  });

  it.each(failures)('%s בקריאת השמות משאירה את השמות האחרונים', async (_label, response) => {
    mockNames.mockResolvedValue({ data: profiles, error: null });
    const good = await resolveWidget('WhoIsHomeWidget');

    mockNames.mockResolvedValue(response);
    const after = await resolveWidget('WhoIsHomeWidget');

    expect(after.result).toEqual(good.result);
    expect(after.result).toMatchObject({ data: [{ name: 'דנה', initials: 'דכ' }, { name: 'יוסי' }] });
    // גם העותק השמור לא נדרס
    expect(JSON.parse(mockStore.get('widget:cache:WhoIsHomeWidget')!).result).toEqual(good.result);
  });

  it('דייר שבאמת אין לו שם מוצג כ"דייר"', async () => {
    mockNames.mockResolvedValue({ data: [profiles[0], { id: 'b', full_name: null }], error: null });
    expect(await loadPresence()).toMatchObject({ state: 'ok', data: [{ name: 'דנה' }, { name: 'דייר', initials: '?' }] });
  });
});
