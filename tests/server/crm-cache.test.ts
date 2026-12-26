import assert from 'node:assert/strict';
import test from 'node:test';
import { cachedCrmRead, invalidateCrmCache } from '@/lib/crm-cache';
import { notificationFeed } from '@/modules/notification-feed';
import type { PrismaClient } from '@/generated/prisma/client';

const actor = { id: 'broker', name: 'Broker', role: 'ADMIN' as const, email: 'broker@example.invalid', productLines: ['AUTO'] };

function setup(t: test.TestContext) {
  const original = process.env;
  process.env = { ...original, BETTER_AUTH_SECRET: 'test-secret', DATABASE_URL: 'postgresql://localhost/fixture', UPSTASH_REDIS_REST_URL: 'https://example.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'test-only' };
  t.after(() => { process.env = original; });
  const store = new Map<string,string>();
  const ttl: number[] = [];
  const mode = { offline: false };
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (mode.offline) throw Error('offline');
    const commands = JSON.parse(String(init.body));
    const run = ([cmd, key, value, , seconds]: string[]) => {
      if (cmd.toLowerCase() === 'mget') return { result: [store.get(key) ?? null, store.get(value) ?? null] };
      if (cmd.toLowerCase() !== 'set') throw Error('unexpected command');
      ttl.push(Number(seconds));
      store.set(key, value);
      return { result: 'OK' };
    };
    return Response.json(Array.isArray(commands[0]) ? commands.map(run) : run(commands));
  });
  return { store, ttl, mode };
}

test('reads isolate the user, grant, filters and area, and do not persist readable search or contact data', async t => {
  const { store, ttl } = setup(t);
  let calls = 0;
  const read = (user: typeof actor = actor, query = 'private-query') =>
    cachedCrmRead('search', user, query, async () => ({ n: ++calls, name: 'private-name' }));
  assert.equal((await read()).n, 1);
  assert.equal((await read()).n, 1);
  assert.equal((await read({ ...actor, id: 'other' })).n, 2);
  assert.equal((await read({ ...actor, productLines: ['HOME'] })).n, 3);
  assert.equal((await read(actor, 'other-query')).n, 4);
  assert.equal((await cachedCrmRead('search', { ...actor, role: 'USER' }, 'private-query', async () => ++calls)), 5);
  assert.doesNotMatch(JSON.stringify([...store]), /private-query|private-name|broker@/);
  assert.ok(ttl.length && ttl.every(seconds => seconds > 0 && seconds <= 60));
  await invalidateCrmCache();
  assert.equal((await read()).n, 6);
});

test('coalesces concurrent loads and ignores a slow result from before invalidation', async t => {
  setup(t);
  const gate = Promise.withResolvers<number>();
  const entered = Promise.withResolvers<void>();
  let calls = 0;
  const load = () => cachedCrmRead('dashboard', actor, null, async () => {
    calls++; entered.resolve(); return gate.promise;
  });
  const first = Promise.all([load(), load()]);
  await entered.promise;
  await invalidateCrmCache();
  gate.resolve(1);
  assert.deepEqual(await first, [1, 1]);
  assert.equal(calls, 1);
  assert.equal(await cachedCrmRead('dashboard', actor, null, async () => 2), 2);
});

test('Redis failures bypass cache and database exceptions are never retried or cached', async t => {
  const { store, mode } = setup(t);
  let calls = 0;
  const read = () => cachedCrmRead('candidates', actor, 'q', async () => ++calls);
  await assert.rejects(cachedCrmRead('candidates', actor, 'q', async () => { calls++; throw Error('db'); }), /db/);
  assert.equal(calls, 1);
  assert.equal(store.size, 0);
  assert.equal(await read(), 2);
  for (const key of store.keys()) store.set(key, 'invalid');
  assert.equal(await read(), 3);
  mode.offline = true;
  assert.equal(await read(), 4);
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  assert.equal(await read(), 5);
});

test('a cached bell summary does not skip incremental events or advance an initial cursor', async t => {
  setup(t);
  const globalDb = globalThis as typeof globalThis & { ajDb?: PrismaClient };
  const original = globalDb.ajDb;
  t.after(() => { globalDb.ajDb = original; });
  let counts = 0;
  const count = async () => ++counts;
  const now = new Date('2026-12-11T11:00:00Z');
  const later = new Date(now.getTime() + 5000);
  const event = { createdAt: later, id: 'new', actorId: actor.id, module: 'clientes', label: 'updated' };
  globalDb.ajDb = {
    crmEvent: { findMany: async ({ take }: { take: number }) => take === 15 ? [] : [event] },
    payment: { count }, renewal: { count }, activity: { count },
  } as unknown as PrismaClient;
  await notificationFeed(actor, 'summary', null, null, now);
  const initial = await notificationFeed(actor, 'summary', null, null, later);
  assert.equal(initial.cursor, now.toISOString());
  const delta = await notificationFeed(actor, 'summary', now, null, later);
  assert.equal(delta.events[0].id, event.id);
  assert.equal(delta.cursor, later.toISOString());
  assert.equal(counts, 3);
});
