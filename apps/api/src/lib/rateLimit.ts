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

/** Throws 429 with Retry-After when the bucket is empty. */
export async function limitOrThrow(key: string, limit: Limit) {
  const r = await take(key, limit);
  if (!r.ok) throw new AppError(429, "too_many", { retryAfter: Math.max(1, r.wait) });
}

/** The general limit on every request. If Redis is down the request goes through: an outage should not lock everyone out. */
export async function generalLimit(key: string, limit: Limit, reply: FastifyReply) {
  let r;
  try {
    r = await take(key, limit);
  } catch {
    return;
  }
  reply.header("ratelimit-limit", limit.limit).header("ratelimit-remaining", r.left);
  if (!r.ok) throw new AppError(429, "too_many", { retryAfter: Math.max(1, r.wait) });
}
