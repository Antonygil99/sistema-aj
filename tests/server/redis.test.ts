import assert from 'node:assert/strict';
import test from 'node:test';
import { getRedis } from '../../lib/redis';
import { getRedis as fromApp } from '@/lib/redis';

test('Redis is lazy, scoped to Upstash and shared across server imports', (t) => {
  const original = process.env;
  process.env = { ...original, UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' };
  t.after(() => { process.env = original; });

  assert.throws(getRedis, /UPSTASH_REDIS_NOT_CONFIGURED/);
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io.ejemplo.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-only';
  assert.throws(getRedis, /UPSTASH_REDIS_INVALID_URL/);
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
  assert.ok(getRedis() === fromApp());
});
