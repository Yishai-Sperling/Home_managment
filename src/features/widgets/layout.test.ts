import { describe, expect, it } from '@jest/globals';
import { rowsForHeight } from './layout';

describe('rowsForHeight', () => {
  it('fits more rows in a taller widget', () => {
    expect(rowsForHeight(180, 26)).toBe(4);
    expect(rowsForHeight(320, 26)).toBe(9);
  });
  it('keeps at least 2 and at most 12 rows', () => {
    expect(rowsForHeight(40, 26)).toBe(2);
    expect(rowsForHeight(2000, 26)).toBe(12);
  });
});
