import { expect, test } from '@jest/globals';
import { beforeMinimum, fromInputs, toDateInput, toTimeInput } from './dateInput';

const base = new Date(2026, 0, 31, 9, 5);

test('formats local date and time', () => {
  expect(toDateInput(base)).toBe('2026-01-31');
  expect(toTimeInput(base)).toBe('09:05');
});

test('round trips and crosses to a shorter month', () => {
  expect(fromInputs(base, '2026-01-31', '09:05')).toEqual(new Date(2026, 0, 31, 9, 5));
  expect(fromInputs(base, '2026-02-28', '23:45')).toEqual(new Date(2026, 1, 28, 23, 45));
});

test('rejects empty or impossible values', () => {
  expect(fromInputs(base, '', '09:05')).toBeNull();
  expect(fromInputs(base, '2026-01-31', '')).toBeNull();
  expect(fromInputs(base, '2026-02-31', '10:00')).toBeNull();
});

test('minimum is compared by day', () => {
  expect(beforeMinimum('2026-01-31', base)).toBe(false);
  expect(beforeMinimum('2026-01-30', base)).toBe(true);
  expect(beforeMinimum('2020-01-01')).toBe(false);
});
