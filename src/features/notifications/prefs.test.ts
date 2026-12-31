import { describe, expect, it } from '@jest/globals';
import { mergePrefs } from './mergePrefs';

describe('mergePrefs', () => {
  it('returns defaults for null/undefined/empty', () => {
    const all = { shopping: true, shopping_bought: true, car: true, announcements: true, issues: true, reminders: true, presence_events: false, share_presence: true };
    expect(mergePrefs(null)).toEqual(all);
    expect(mergePrefs(undefined)).toEqual(all);
    expect(mergePrefs({})).toEqual(all);
  });
  it('keeps explicit false and fills missing keys', () => {
    expect(mergePrefs({ car: false })).toEqual({ shopping: true, shopping_bought: true, car: false, announcements: true, issues: true, reminders: true, presence_events: false, share_presence: true });
  });
  it('ignores non-boolean values and unknown keys', () => {
    const r = mergePrefs({ shopping: 'no', issues: false, extra: 1 } as never);
    expect(r).toEqual({ shopping: true, shopping_bought: true, car: true, announcements: true, issues: false, reminders: true, presence_events: false, share_presence: true });
  });
});
