import type { FastifyReply } from "fastify";
import { AppError } from "./errors";
import { redis } from "./redis";

/**
 * A token bucket in Redis, so the limit holds across every API server.
 * Refills smoothly: `limit` requests per `windowSec`, with bursts up to `limit`.
 */
const SCRIPT = `
local b = redis.call('HMGET', KEYS[1], 'n', 't')
local limit, window, now, cost = tonumber(ARGV[1]), tonumber(ARGV[2]) * 1000, tonumber(ARGV[3]), tonumber(ARGV[4])
local n, t = tonumber(b[1]) or limit, tonumber(b[2]) or now
n = math.min(limit, n + math.max(0, now - t) * limit / window)
local ok = 0
if n >= cost then n = n - cost ok = 1 end
redis.call('HSET', KEYS[1], 'n', n, 't', now)
redis.call('PEXPIRE', KEYS[1], window)
local wait = 0
if ok == 0 then wait = math.ceil((cost - n) * window / limit / 1000) end
return {ok, math.floor(n), wait}
`;

export type Limit = { limit: number; windowSec: number };

export async function take(key: string, { limit, windowSec }: Limit, cost = 1) {
  const [ok, left, wait] = (await redis.eval(SCRIPT, 1, `rl:${key}`, limit, windowSec, Date.now(), cost)) as [number, number, number];
  return { ok: ok === 1, left, wait };
}

const here = new Map<string, { n: number; until: number }>();
export function takeHere(key: string, { limit, windowSec }: Limit) {
  const now = Date.now();
  if (here.size > 50_000) for (const [k, v] of here) if (v.until < now) here.delete(k);
  if (here.size > 100_000) here.clear();
  let b = here.get(key);
  if (!b || b.until < now) here.set(key, (b = { n: 0, until: now + windowSec * 1000 }));
  b.n++;
  return { ok: b.n <= limit, left: Math.max(0, limit - b.n), wait: Math.ceil((b.until - now) / 1000) };
}

/** Throws 429 with Retry-After when the bucket is empty. */
export async function limitOrThrow(key: string, limit: Limit) {
  const r = await take(key, limit);
  if (!r.ok) throw new AppError(429, "too_many", { retryAfter: Math.max(1, r.wait) });
}

/** The general limit on every request. It keeps working without Redis. */
export async function generalLimit(key: string, limit: Limit, reply: FastifyReply) {
  // While Redis is away each server counts for itself, so the door is never left open.
  const r = await take(key, limit).catch(() => takeHere(key, limit));
  reply.header("ratelimit-limit", limit.limit).header("ratelimit-remaining", r.left);
  if (!r.ok) throw new AppError(429, "too_many", { retryAfter: Math.max(1, r.wait) });
}
