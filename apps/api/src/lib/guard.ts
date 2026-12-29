import { config } from "../config";
import { AppError } from "./errors";
import { redis } from "./redis";

/**
 * Stops floods from one place. An address that keeps sending after it was told to slow down is shut out for a while.
 * The answer to a blocked address comes from memory, so a flood costs almost nothing: no database, no Redis.
 */
const blocked = new Map<string, number>();
const strikes = new Map<string, { n: number; until: number }>();

/** One home or phone line holds a whole /64 of IPv6 addresses, so those count as one. */
export function placeOf(ip: string) {
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (v4 || !ip.includes(":")) return v4 ?? ip;
  const [head = "", tail] = ip.toLowerCase().split("%")[0]!.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function refuseBlocked(place: string) {
  const until = blocked.get(place);
  if (!until) return;
  const left = Math.ceil((until - Date.now()) / 1000);
  if (left <= 0) return void blocked.delete(place);
  throw new AppError(429, "too_many", { retryAfter: left });
}

/** Called each time an address runs over its limit. */
export function strike(place: string) {
  const now = Date.now();
  if (strikes.size > 20_000) for (const [k, v] of strikes) if (v.until < now) strikes.delete(k);
  if (strikes.size > 50_000) strikes.clear();
  let s = strikes.get(place);
  if (!s || s.until < now) strikes.set(place, (s = { n: 0, until: now + 60_000 }));
  if (++s.n < config.BLOCK_AFTER) return;
  strikes.delete(place);
  if (blocked.size > 100_000) blocked.clear();
  blocked.set(place, now + config.BLOCK_MINUTES * 60_000);
  console.warn("Blocked for sending too much:", place);
  // Tell the other servers. If Redis is away, each server still finds out for itself.
  void redis.set(`block:${place}`, "1", "EX", config.BLOCK_MINUTES * 60).catch(() => null);
}

/** Picks up the blocks other servers made. */
export async function syncBlocks() {
  let cursor = "0";
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", "block:*", "COUNT", 500);
    cursor = next;
    for (const k of keys) {
      const ttl = await redis.ttl(k);
      if (ttl > 0) blocked.set(k.slice(6), Date.now() + ttl * 1000);
    }
  } while (cursor !== "0");
}
export const clearBlocks = () => { blocked.clear(); strikes.clear(); };
