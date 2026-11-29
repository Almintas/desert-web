import './env/db-name';
import { createTestContext, type TestContext } from './helpers';

describe('MONGODB_DB_NAME', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx?.connection.dropDatabase();
    await ctx?.app.close();
  });

  it('the API connects to the given DB, not to the MONGODB_URI path', () => {
    expect(process.env.MONGODB_URI).toContain('/desert-web-test');
    expect(ctx.connection.db!.databaseName).toBe('desert-web-dbname-test');
  });
});
