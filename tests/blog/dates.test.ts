import { describe, expect, it } from 'vitest';
import { formatPostDate } from '../../src/lib/dates';

describe('formatPostDate', () => {
  it('shows a date saved without a time as that calendar day', () => {
    expect(formatPostDate('2026-03-01')).toBe('March 1, 2026');
    expect(formatPostDate('2026-03-01T00:00:00.000Z')).toBe('March 1, 2026');
  });

  it('converts a real time to Central, which can move it to the day before', () => {
    expect(formatPostDate('2026-03-01T03:30:00Z')).toBe('February 28, 2026');
    expect(formatPostDate('2026-03-01T18:00:00Z')).toBe('March 1, 2026');
  });

  it('uses the short month when asked', () => {
    expect(formatPostDate('2026-09-15', 'short')).toBe('Sep 15, 2026');
  });

  it('returns input it cannot parse unchanged', () => {
    expect(formatPostDate('not a date')).toBe('not a date');
  });
});
