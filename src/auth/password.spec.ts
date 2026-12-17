import { randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword } from './password';

describe('Argon2id', () => {
  const password = randomBytes(24).toString('hex');

  it('uses a fresh salt and the same cost for each account', async () => {
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(second).not.toBe(first);
    expect(first).not.toContain(password);
  });

  it('checks the exact password without trimming or changing case', async () => {
    const encoded = await hashPassword(' AbC' + password);
    expect(await verifyPassword(encoded, ' AbC' + password)).toBe(true);
    expect(await verifyPassword(encoded, 'AbC' + password)).toBe(false);
    expect(await verifyPassword(encoded, ' abc' + password)).toBe(false);
  });
});
