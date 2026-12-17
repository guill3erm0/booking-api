export function requiredEnv(name: 'DATABASE_URL' | 'SEED_PASSWORD'): string {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing ${name}. See .env.example.`);
  return value;
}
