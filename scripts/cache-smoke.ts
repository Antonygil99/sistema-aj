import { randomUUID } from 'node:crypto';
import { cachedCrmRead } from '../src/lib/crm-cache';

// A synthetic, short-lived value exercises the same encrypted read/write path without opening a CRM session.
async function verify() {
  const actor = { id: randomUUID(), role: 'USER', email: 'cache-check@example.invalid' };
  let loads = 0;
  const read = () => cachedCrmRead('candidates', actor, 'deploy-check', async () => ++loads);
  if (await read() !== 1 || await read() !== 1 || loads !== 1) throw Error('CACHE_MISS');
  console.log('AJ_REDIS_ROUNDTRIP_OK');
}

verify().catch(() => { process.exitCode = 1; });
