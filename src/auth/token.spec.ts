import { tokenOptions } from './token';

describe('login signing key', () => {
  it.each(['', 'too-short', ' '.repeat(64)])('refuses a missing or weak secret %#', (secret) => {
    expect(() => tokenOptions(secret)).toThrow('JWT_SECRET');
  });
});
