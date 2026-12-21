import { describe, expect, it, jest } from '@jest/globals';
import { loadPresence, loadShopping } from './data';

const mockProfile = jest.fn<() => Promise<unknown>>();

jest.mock('@react-native-async-storage/async-storage', () => ({ getAllKeys: async () => [] }));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockProfile() }) }) }),
  },
}));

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
