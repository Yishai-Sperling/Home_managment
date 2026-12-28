import { describe, expect, test } from '@jest/globals';
import { canDeleteAnnouncement, parseEventDate, shiftDate, sortAnnouncements , announcementToForm, canEditAnnouncement, formToAnnouncementFields, isAnnouncementActive, splitAnnouncements } from './helpers';
import type { Announcement } from '@/types/database';


const a = (id: string, created_at: string, created_by = 'u1'): Announcement => ({
  id, house_id: 'h', title: id, body: null, type: 'general', priority: 'normal', event_date: null, created_by, created_at,
});

test('sorts newest first', () => {
  expect(sortAnnouncements([a('1', '2026-01-01'), a('2', '2026-02-01')]).map((x) => x.id)).toEqual(['2', '1']);
});
test('delete permission', () => {
  expect(canDeleteAnnouncement(a('1', 'x'), 'u1', false)).toBe(true);
  expect(canDeleteAnnouncement(a('1', 'x'), 'u2', false)).toBe(false);
  expect(canDeleteAnnouncement(a('1', 'x'), 'u2', true)).toBe(true);
  expect(canDeleteAnnouncement(a('1', 'x'), undefined, true)).toBe(false);
});
test('date parsing and shifting', () => {
  expect(parseEventDate('2026-02-30')).toBeNull();
  expect(parseEventDate('2026-02-28')).toBe('2026-02-28');
  expect(shiftDate('2026-02-28', 1)).toBe('2026-03-01');
  expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31');
});
const ann: Announcement = { id: '1', house_id: 'h', title: 'T', body: null, type: 'event', priority: 'high', event_date: '2026-01-05', created_by: 'u', created_at: 'x' };
test('edit permissions and form mapping', () => {
  expect(canEditAnnouncement(ann, 'u', false)).toBe(true);
  expect(canEditAnnouncement(ann, 'z', false)).toBe(false);
  const f = announcementToForm(ann);
  expect(f).toEqual({ title: 'T', body: '', type: 'event', priority: 'high', dateText: '2026-01-05' });
  expect(formToAnnouncementFields(f)).toEqual({ title: 'T', body: null, type: 'event', priority: 'high', event_date: '2026-01-05' });
  expect(formToAnnouncementFields({ ...f, dateText: '2026-13-40' })).toBeNull();
  expect(formToAnnouncementFields({ ...f, title: ' ' })).toBeNull();
  expect(formToAnnouncementFields({ ...f, dateText: '' })?.event_date).toBeNull();
});

describe('old announcements', () => {
  // 28/12/2026, 22:00 local time
  const now = new Date(2026, 11, 28, 22, 0);
  const at = (event_date: string | null, created_at: string) => ({ event_date, created_at });
  test('dated: shown through the event day, hidden from the next day', () => {
    expect(isAnnouncementActive(at('2026-12-28T00:00:00+00:00', '2026-12-01T10:00:00Z'), now)).toBe(true);
    expect(isAnnouncementActive(at('2027-01-05T00:00:00+00:00', '2026-12-01T10:00:00Z'), now)).toBe(true);
    expect(isAnnouncementActive(at('2026-12-27T00:00:00+00:00', '2026-12-27T10:00:00Z'), now)).toBe(false);
    expect(isAnnouncementActive(at('2026-12-08 00:00:00+00', '2026-12-02T06:23:44Z'), now)).toBe(false);
  });
  test('undated: hidden 14 days after posting', () => {
    expect(isAnnouncementActive(at(null, new Date(now.getTime() - 13 * 864e5).toISOString()), now)).toBe(true);
    expect(isAnnouncementActive(at(null, new Date(now.getTime() - 15 * 864e5).toISOString()), now)).toBe(false);
    expect(isAnnouncementActive(at(null, 'not a date'), now)).toBe(true);
  });
  test('split keeps order', () => {
    const list = [
      { id: 'a', ...at(null, new Date(now.getTime() - 864e5).toISOString()) },
      { id: 'b', ...at('2026-12-02', '2026-12-02T17:09:16Z') },
      { id: 'c', ...at('2026-12-31', '2026-11-01T00:00:00Z') },
    ];
    const { active, old } = splitAnnouncements(list, now);
    expect(active.map((x) => x.id)).toEqual(['a', 'c']);
    expect(old.map((x) => x.id)).toEqual(['b']);
  });
});
