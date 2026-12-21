import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { clearCache, loadPresence, loadShopping } from './data';
import { resolveWidget } from './pipeline';

const mockProfile = jest.fn<() => Promise<unknown>>();
const mockMembers = jest.fn<() => Promise<unknown>>();
const mockSelect = jest.fn<(columns: string) => void>();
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
      select: (columns: string) => {
        if (table === 'house_members') mockSelect(columns);
        // profiles: eq().maybeSingle() לפרופיל שלי. house_members: eq().order()
        return { eq: () => (table === 'house_members' ? { order: () => mockMembers() } : { maybeSingle: () => mockProfile() }) };
      },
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
  const dana = { full_name: 'דנה כהן', avatar_color: null };
  const yossi = { full_name: 'יוסי לוי', avatar_color: null };
  const rows = (a: object | null = dana, b: object | null = yossi) => ({
    data: [{ user_id: 'a', presence: 'home', profile: a }, { user_id: 'b', presence: 'away', profile: b }],
    error: null,
  });
  const joined = () => mockSelect.mock.calls.map(([columns]) => columns.includes('profiles('));

  beforeEach(() => {
    mockProfile.mockResolvedValue({ data: { current_house_id: 'h' }, error: null });
    mockMembers.mockResolvedValue(rows());
  });

  it('בפעם הראשונה הדיירים והשמות מגיעים בשאילתה אחת, ואחר כך מתרעננת רק הנוכחות', async () => {
    await loadPresence();
    const second = await loadPresence();
    expect(joined()).toEqual([true, false]);
    expect(second).toMatchObject({ state: 'ok', data: [{ name: 'דנה', initials: 'דכ' }, { name: 'יוסי' }] });
  });

  it('דייר שלא שמור בטלפון מביא שוב את השמות', async () => {
    await loadPresence();
    const withNew = [...rows().data, { user_id: 'c', presence: 'home', profile: { full_name: 'נועה', avatar_color: null } }];
    mockMembers.mockResolvedValue({ data: withNew, error: null });
    const result = await loadPresence();
    expect(joined()).toEqual([true, false, true]);
    expect(result).toMatchObject({ data: expect.arrayContaining([expect.objectContaining({ name: 'נועה' })]) });
  });

  it('רענון מלא (פתיחת האפליקציה) ושמות בני יותר מיום מביאים את השמות מחדש', async () => {
    await loadPresence();
    await loadPresence({ freshNames: true });
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
    await loadPresence();
    now.mockRestore();
    expect(joined()).toEqual([true, true, true]);
  });

  it('התנתקות מוחקת גם את השמות השמורים', async () => {
    await loadPresence();
    await clearCache();
    expect(mockStore.size).toBe(0);
  });

  const failures = [
    ['שגיאה (הבקשה לא הגיעה לשרת)', { data: null, error: { message: 'TypeError: Network request failed' } }],
    ['דייר בלי פרופיל בתשובה', rows(dana, null)],
  ] as const;

  it.each(failures)('%s משאירה את השמות האחרונים', async (_label, response) => {
    const good = await resolveWidget('WhoIsHomeWidget', 'open');

    mockMembers.mockResolvedValue(response);
    const after = await resolveWidget('WhoIsHomeWidget', 'open');

    expect(after.result).toEqual(good.result);
    expect(after.result).toMatchObject({ data: [{ name: 'דנה', initials: 'דכ' }, { name: 'יוסי' }] });
    // גם העותק השמור לא נדרס
    expect(JSON.parse(mockStore.get('widget:cache:WhoIsHomeWidget')!).result).toEqual(good.result);
  });

  it('דייר שבאמת אין לו שם מוצג כ"דייר"', async () => {
    mockMembers.mockResolvedValue(rows(dana, { full_name: null, avatar_color: null }));
    expect(await loadPresence()).toMatchObject({ state: 'ok', data: [{ name: 'דנה' }, { name: 'דייר', initials: '?' }] });
  });
});
