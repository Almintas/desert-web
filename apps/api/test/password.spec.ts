import { hashPassword, verifyPassword } from '../src/admin-auth/password';

describe('password hash (scrypt)', () => {
  const password = 'labai-slaptas-123';

  it('a correct password is verified', async () => {
    const hash = await hashPassword(password);
    expect(hash).toMatch(/^scrypt\$\d+\$\d+\$\d+\$[\w-]+\$[\w-]+$/);
    expect(await verifyPassword(password, hash)).toBe(true);
  });

  it('a wrong password is rejected', async () => {
    const hash = await hashPassword(password);
    expect(await verifyPassword('labai-slaptas-124', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('hashes of the same password differ (random salt)', async () => {
    const [a, b] = await Promise.all([hashPassword(password), hashPassword(password)]);
    expect(a).not.toBe(b);
    expect(await verifyPassword(password, a)).toBe(true);
    expect(await verifyPassword(password, b)).toBe(true);
  });

  it('a corrupted or foreign-format hash returns false, not an error', async () => {
    expect(await verifyPassword(password, 'nesąmonė')).toBe(false);
    expect(await verifyPassword(password, 'scrypt$999999999$8$1$abc$def')).toBe(false);
    expect(await verifyPassword(password, 'bcrypt$1$2$3$4$5')).toBe(false);
  });
});
