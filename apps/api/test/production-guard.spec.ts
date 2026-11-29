import { assertNotProduction } from '../src/scripts/production-guard';

describe('sample data scripts in production', () => {
  it('NODE_ENV=production without the flag: an error with an explanation', () => {
    expect(() =>
      assertNotProduction('products:add', ['node', 'x'], { NODE_ENV: 'production' }),
    ).toThrow(/products:add: refusing to run with NODE_ENV=production.*--allow-production/);
  });

  it('allowed with --allow-production', () => {
    expect(() =>
      assertNotProduction('seed', ['node', 'x', '--allow-production'], { NODE_ENV: 'production' }),
    ).not.toThrow();
  });

  it('allowed outside production', () => {
    expect(() =>
      assertNotProduction('seed', ['node', 'x'], { NODE_ENV: 'development' }),
    ).not.toThrow();
    expect(() => assertNotProduction('seed', ['node', 'x'], {})).not.toThrow();
  });
});
