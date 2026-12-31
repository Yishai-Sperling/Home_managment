/** @jest-environment node */
import { expect, test } from '@jest/globals';
import { boughtCheck, buildBoughtBody } from '../../../supabase/functions/notify-house/bought';

const SON = 'son-id';
const DAD = 'dad-id';

test('one item', () => {
  expect(buildBoughtBody('אבא', ['חלב (2)'])).toBe('אבא קנה/תה: חלב (2)');
});

test('several items in one message', () => {
  expect(buildBoughtBody('אבא', ['חלב', 'לחם', 'ביצים'])).toBe('אבא קנה/תה 3 פריטים: חלב, לחם, ביצים');
});

test('long list is shortened', () => {
  const items = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז'];
  expect(buildBoughtBody('אבא', items)).toBe('אבא קנה/תה 7 פריטים: א, ב, ג, ד, ה ועוד 2');
});

test('missing name falls back', () => {
  expect(buildBoughtBody('  ', ['חלב'])).toBe('דייר קנה/תה: חלב');
});

const H = 'house-id';
const NOW = new Date('2026-12-31T10:00:00Z');

test('bought by someone else: check from the time it was marked', () => {
  expect(boughtCheck(
    { status: 'bought', house_id: H, added_by: SON, bought_by: DAD, bought_at: '2026-12-31T09:59:50Z' },
    { status: 'pending', house_id: H, added_by: SON },
    NOW,
  )).toEqual({ house: H, addedBy: SON, boughtBy: DAD, since: '2026-12-31T09:59:50Z' });
});

test('bought by the person who added it: no notification', () => {
  expect(boughtCheck(
    { status: 'bought', house_id: H, added_by: DAD, bought_by: DAD, bought_at: 'x' },
    { status: 'pending', house_id: H, added_by: DAD },
  )).toBeNull();
});

test('undo before it was sent: re-check the rest of the group from now', () => {
  expect(boughtCheck(
    { status: 'pending', house_id: H, added_by: SON, bought_by: null },
    { status: 'bought', house_id: H, added_by: SON, bought_by: DAD, bought_at: 'x', bought_notified_at: null },
    NOW,
  )).toEqual({ house: H, addedBy: SON, boughtBy: DAD, since: NOW.toISOString() });
});

test('no check for edits, own undo, already-sent undo or unknown buyer', () => {
  const sent = { status: 'bought', house_id: H, added_by: SON, bought_by: DAD, bought_notified_at: 'y' };
  expect(boughtCheck({ ...sent, status: 'pending' }, sent)).toBeNull();
  expect(boughtCheck({ ...sent, name: 'x' }, sent)).toBeNull();
  expect(boughtCheck(
    { status: 'pending', house_id: H, added_by: DAD }, { status: 'bought', house_id: H, added_by: DAD, bought_by: DAD },
  )).toBeNull();
  expect(boughtCheck(
    { status: 'bought', house_id: H, added_by: SON, bought_at: 'x' }, { status: 'pending', house_id: H, added_by: SON },
  )).toBeNull();
  expect(boughtCheck(null, null)).toBeNull();
});
