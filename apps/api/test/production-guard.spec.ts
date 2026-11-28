import { assertNotProduction } from '../src/scripts/production-guard';

describe('pavyzdinių duomenų skriptai produkcijoje', () => {
  it('NODE_ENV=production be vėliavėlės: klaida su paaiškinimu', () => {
    expect(() =>
      assertNotProduction('products:add', ['node', 'x'], { NODE_ENV: 'production' }),
    ).toThrow(/products:add: refusing to run with NODE_ENV=production.*--allow-production/);
  });

  it('su --allow-production leidžiama', () => {
    expect(() =>
      assertNotProduction('seed', ['node', 'x', '--allow-production'], { NODE_ENV: 'production' }),
    ).not.toThrow();
  });

  it('ne produkcijoje leidžiama', () => {
    expect(() =>
      assertNotProduction('seed', ['node', 'x'], { NODE_ENV: 'development' }),
    ).not.toThrow();
    expect(() => assertNotProduction('seed', ['node', 'x'], {})).not.toThrow();
  });
});
