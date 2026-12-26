import 'server-only';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { AreaActor } from '@/modules/areas/policy';
import { getRedis } from './redis';

// Only derived, JSON-safe reads. Never cache sessions, access grants or write authorization.
const lifetime = { dashboard: 60, notifications: 45, search: 45, candidates: 30 } as const;
type View = keyof typeof lifetime;
const pending = new Map<string, Promise<unknown>>();
const maxBytes = 128 * 1024;
const digest = (key: string | Buffer, value: string) => createHmac('sha256', key).update(value).digest();

function context() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || !process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return;
  const scope = JSON.stringify([process.env.VERCEL_ENV ?? 'local', process.env.DATABASE_URL || process.env.DATA_URL]);
  const key = digest(secret, 'aj:cache:v1:' + scope);
  return { key, prefix: 'aj:v1:' + digest(key, 'namespace').toString('hex').slice(0, 24) };
}

// Bind encrypted data to the precise user, grant, filters and revision via authenticated data.
function encode(key: Buffer, id: string, value: unknown) {
  const json = Buffer.from(JSON.stringify(value));
  if (json.length > maxBytes) return;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(id));
  const payload = Buffer.concat([cipher.update(json), cipher.final()]);
  return 'v1.' + Buffer.concat([iv, cipher.getAuthTag(), payload]).toString('base64');
}

function decode<T>(key: Buffer, id: string, raw: string): T {
  if (!raw.startsWith('v1.') || raw.length > 2 * maxBytes) throw Error('INVALID_CACHE_ENTRY');
  const bytes = Buffer.from(raw.slice(3), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
}

function report(view: View | 'revision', status: 'hit' | 'miss' | 'fallback') {
  if (process.env.VERCEL_ENV === 'production') console.info('aj_cache', view, status);
}

// Rotate instead of deleting individual keys. An older in-flight read cannot repopulate the new revision.
export async function invalidateCrmCache() {
  const ctx = context();
  if (!ctx) return;
  try {
    await getRedis().set(ctx.prefix + ':revision', randomUUID(), { ex: 86400 });
  } catch { report('revision', 'fallback'); }
}

export async function cachedCrmRead<T>(view: View, actor: AreaActor, filters: unknown, load: () => Promise<T>): Promise<T> {
  const ctx = context();
  if (!ctx || !actor.id || !actor.email) return load();
  const scope = [actor.id, actor.email, actor.role, actor.productLines ?? [], filters];
  const id = ctx.prefix + ':' + view + ':' + digest(ctx.key, JSON.stringify(scope)).toString('hex');
  let revision: string | null, raw: string | null;
  try {
    // One round trip per hit. Compare revisions even when a slow read finishes after a write.
    [revision, raw] = await getRedis().mget<[string | null, string | null]>(ctx.prefix + ':revision', id);
    if (raw !== null) {
      const entry = decode<{ revision: string | null; data: T }>(ctx.key, id, raw);
      if (entry.revision === revision) {
        report(view, 'hit');
        return entry.data;
      }
    }
  } catch {
    report(view, 'fallback');
    return load();
  }
  const pendingKey = id + ':' + revision;
  const existing = pending.get(pendingKey);
  if (existing) return existing as Promise<T>;
  const read = async () => {
    report(view, 'miss');
    const result = await load();
    try {
      const payload = encode(ctx.key, id, { revision, data: result });
      if (payload) await getRedis().set(id, payload, { ex: lifetime[view] });
    } catch { report(view, 'fallback'); }
    return result;
  };
  const task = read();
  pending.set(pendingKey, task);
  try { return await task; } finally { pending.delete(pendingKey); }
}
