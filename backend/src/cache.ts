import Redis from "ioredis";

// A cache-aside store with a version key per scope.
//
// Reads are cached under `blogify:<scope>:v<version>:<key>`. A write never walks
// the cache to delete entries: it increments the scope's version, so every entry
// written under the old version becomes unreachable at once. The entries keep
// their TTL and fall out of Redis on their own.
//
// The store is optional. Without REDIS_URL (tests, local runs, a deployment that
// does not need it) every read goes to the database and nothing is written. A
// Redis that stops answering is treated the same way: the read falls through to
// the database instead of failing the request.
export type CacheStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  incr(key: string): Promise<number>;
};

const createRedisStore = (url: string): CacheStore => {
  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    // Fail fast instead of queueing commands while the connection is down, so a
    // dead Redis costs one failed round trip and not a stalled request.
    enableOfflineQueue: false,
  });

  client.on("error", (error: Error) => {
    console.error(`Redis error: ${error.message}`);
  });

  return {
    get: (key) => client.get(key),
    set: async (key, value, ttlSeconds) => {
      await client.set(key, value, "EX", ttlSeconds);
    },
    incr: (key) => client.incr(key),
  };
};

// An in-memory store with the same contract, used by the tests so they do not
// need a Redis instance.
export const memoryStore = (): CacheStore => {
  const entries = new Map<string, { value: string; expiresAt: number }>();

  return {
    get: async (key) => {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= Date.now()) {
        entries.delete(key);
        return null;
      }
      return entry.value;
    },
    set: async (key, value, ttlSeconds) => {
      entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
    incr: async (key) => {
      // Version keys are counters: they live as long as the store does, so a
      // bumped version is visible to the next read.
      const next = Number(entries.get(key)?.value ?? 0) + 1;
      entries.set(key, { value: String(next), expiresAt: Number.MAX_SAFE_INTEGER });
      return next;
    },
  };
};

let store: CacheStore | null = process.env.REDIS_URL
  ? createRedisStore(process.env.REDIS_URL)
  : null;

// Swaps the store, so a test can drive the cache without a server.
export const setStore = (next: CacheStore | null) => {
  store = next;
};

export const cacheEnabled = () => store !== null;

const versionKey = (scope: string) => `blogify:${scope}:version`;
const entryKey = (scope: string, version: string, key: string) =>
  `blogify:${scope}:v${version}:${key}`;

const currentVersion = async (scope: string): Promise<string> => {
  if (!store) return "0";
  try {
    return (await store.get(versionKey(scope))) ?? "0";
  } catch (error) {
    return "0";
  }
};

// Makes every entry written under the current version of this scope unreachable.
export const invalidate = async (scope: string) => {
  if (!store) return;
  try {
    await store.incr(versionKey(scope));
  } catch (error) {
    // The write already succeeded; the TTL is the backstop for a missed bump.
    console.error(`Could not invalidate "${scope}": ${(error as Error).message}`);
  }
};

export const cacheRead = async <T>(
  scope: string,
  key: string,
  ttlSeconds: number,
  load: () => Promise<T>
): Promise<{ value: T; hit: boolean }> => {
  if (!store) return { value: await load(), hit: false };

  const version = await currentVersion(scope);
  const key2 = entryKey(scope, version, key);

  try {
    const cached = await store.get(key2);
    if (cached !== null) return { value: JSON.parse(cached) as T, hit: true };
  } catch (error) {
    console.error(`Cache read failed: ${(error as Error).message}`);
  }

  const value = await load();

  try {
    await store.set(key2, JSON.stringify(value), ttlSeconds);
  } catch (error) {
    console.error(`Cache write failed: ${(error as Error).message}`);
  }

  return { value, hit: false };
};
