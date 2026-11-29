import type { CurrentSaleWindowResponse, PublicSaleWindowDto } from '@desert-web/shared';
import { describe, expect, it } from 'vitest';
import { isOutdated, withoutEnded } from './window-time';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const win = (id: string, opensAt: string, closesAt: string) =>
  ({ id, opensAt, closesAt }) as PublicSaleWindowDto;

const current = (
  openWindows: PublicSaleWindowDto[],
  upcoming: PublicSaleWindowDto | null = null,
): CurrentSaleWindowResponse => ({ open: openWindows[0] ?? null, openWindows, upcoming });

describe('isOutdated', () => {
  it('open ones not closed yet, the nearest not opened yet: no', () => {
    expect(isOutdated(current([win('a', at(-60), at(60))], win('b', at(30), at(90))), NOW)).toBe(
      false,
    );
    expect(isOutdated(current([]), NOW)).toBe(false);
  });

  it('an open window already closed: yes', () => {
    expect(isOutdated(current([win('a', at(-60), at(0))]), NOW)).toBe(true);
  });

  it('the nearest should already have opened: yes', () => {
    expect(isOutdated(current([], win('b', at(-1), at(60))), NOW)).toBe(true);
  });
});

describe('withoutEnded', () => {
  it('removes the closed ones, `open` is the first one left', () => {
    const result = withoutEnded(
      current([win('a', at(-90), at(-5)), win('b', at(-60), at(60))]),
      NOW,
    );
    expect(result.openWindows.map((w) => w.id)).toEqual(['b']);
    expect(result.open?.id).toBe('b');
  });

  it('all closed: open null', () => {
    const result = withoutEnded(current([win('a', at(-90), at(-5))]), NOW);
    expect(result).toMatchObject({ open: null, openWindows: [] });
  });
});
