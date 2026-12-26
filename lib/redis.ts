import 'server-only';
import { Redis } from '@upstash/redis';

let client: Redis | undefined;

// Initialize only on first use so unrelated CRM routes can run without Redis.
export function getRedis(): Redis {
  if (client) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) throw new Error('UPSTASH_REDIS_NOT_CONFIGURED');
  if (!/^https:\/\/[a-z0-9.-]+\.upstash\.io\/?$/i.test(url)) {
    throw new Error('UPSTASH_REDIS_INVALID_URL');
  }
  client = new Redis({
    url, token, cache: 'no-store', retry: false,
    signal: () => AbortSignal.timeout(800),
  });
  return client;
}
