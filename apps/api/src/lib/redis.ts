import { Redis } from "ioredis";
import { config } from "../config";

export const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: true, connectTimeout: 5_000 });
redis.on("error", (e) => console.error("redis", e.message));

/** BullMQ needs its own connection settings. */
export const queueConnection = () => new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });

const running = new Map<string, Promise<unknown>>();

/**
 * Read through a short cache. When many requests ask for the same thing at once,
 * only one goes to the database and the rest wait for its answer.
 */
export async function cached<T>(key: string, ttlSec: number, load: () => Promise<T>): Promise<T> {
  const full = `cache:${key}`;
  const hit = await redis.get(full).catch(() => null);
  if (hit) return JSON.parse(hit) as T;
  const busy = running.get(full);
  if (busy) return busy as Promise<T>;
  const work = load()
    .then(async (v) => {
      await redis.set(full, JSON.stringify(v), "EX", ttlSec).catch(() => null);
      return v;
    })
    .finally(() => running.delete(full));
  running.set(full, work);
  return work;
}
export const dropCache = (...keys: string[]) => redis.del(...keys.map((k) => `cache:${k}`)).catch(() => 0);
