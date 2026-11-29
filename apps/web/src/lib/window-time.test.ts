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
  it('atidaryti dar neuždaryti, artimiausias dar neatsidarė: ne', () => {
    expect(isOutdated(current([win('a', at(-60), at(60))], win('b', at(30), at(90))), NOW)).toBe(
      false,
    );
    expect(isOutdated(current([]), NOW)).toBe(false);
  });

  it('atidarytas langas jau uždarytas: taip', () => {
    expect(isOutdated(current([win('a', at(-60), at(0))]), NOW)).toBe(true);
  });

  it('artimiausias jau turėjo atsidaryti: taip', () => {
    expect(isOutdated(current([], win('b', at(-1), at(60))), NOW)).toBe(true);
  });
});

describe('withoutEnded', () => {
  it('pašalina uždarytus, `open` – pirmas likęs', () => {
    const result = withoutEnded(
      current([win('a', at(-90), at(-5)), win('b', at(-60), at(60))]),
      NOW,
    );
    expect(result.openWindows.map((w) => w.id)).toEqual(['b']);
    expect(result.open?.id).toBe('b');
  });

  it('visi uždaryti: open null', () => {
    const result = withoutEnded(current([win('a', at(-90), at(-5))]), NOW);
    expect(result).toMatchObject({ open: null, openWindows: [] });
  });
});
