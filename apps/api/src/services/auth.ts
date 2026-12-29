import type { AuthTokens, Lang } from "@daraj/shared";
import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt, or, sql } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { config, isProd } from "../config";
import { db, t } from "../db";
import { digits, hashToken, hmac, newToken, same } from "../lib/crypto";
import { fail } from "../lib/errors";
import { toE164 } from "../lib/phone";
import { sendOtpQueued } from "../lib/queue";
import { placeOf } from "../lib/guard";
import { limitOrThrow } from "../lib/rateLimit";
import { redis } from "../lib/redis";
import { getSetting } from "../lib/settings";

export const TEST_CODE = "123456";
const OTP_TTL = 300;
const RESEND_AFTER = 30;
const MAX_TRIES = 5;
const ACCESS_SEC = 15 * 60;
const secret = new TextEncoder().encode(config.JWT_SECRET);

/** Test mode signs anyone in with a fixed code, so it can never be on for a real production server. */
export async function otpTestMode() {
  const cfg = await getSetting("otp");
  return (!isProd || config.DEMO_MODE) && (cfg.testMode || !cfg.enabled);
}

export async function requestOtp(input: string, ip: string, lang: Lang) {
  const phone = toE164(input, await getSetting("market"));
  await limitOrThrow(`otp:ip:${placeOf(ip)}`, { limit: 20, windowSec: 3600 });
  const wait = await redis.ttl(`otp:wait:${phone}`);
  if (wait > 0) return fail(429, "too_many", { retryAfter: wait });
  await limitOrThrow(`otp:phone:${phone}`, { limit: 5, windowSec: 3600 });
  await limitOrThrow("otp:all", { limit: config.OTP_PER_HOUR, windowSec: 3600 });

  const test = await otpTestMode();
  const cfg = await getSetting("otp");
  if (!test && !cfg.enabled) return fail(503, "otp_not_set_up");
  const code = test ? TEST_CODE : digits(6);
  await redis.multi()
    .set(`otp:code:${phone}`, hmac(phone, code), "EX", OTP_TTL)
    .del(`otp:tries:${phone}`)
    .set(`otp:wait:${phone}`, "1", "EX", RESEND_AFTER)
    .exec();
  if (!test) {
    const r = await sendOtpQueued({ phone, otp: code, lang }).catch(() => ({ ok: false }));
    if (!r.ok) {
      await redis.del(`otp:code:${phone}`, `otp:wait:${phone}`);
      return fail(502, "otp_send_failed");
    }
  }
  return { phone, resendInSec: RESEND_AFTER, testCode: test ? TEST_CODE : null };
}

export async function verifyOtp(input: string, code: string, ip: string, lang: Lang) {
  const phone = toE164(input, await getSetting("market"));
  await limitOrThrow(`otpv:ip:${placeOf(ip)}`, { limit: 60, windowSec: 3600 });
  // Count the try before checking, so parallel guesses cannot slip past the limit.
  const res = await redis.multi().incr(`otp:tries:${phone}`).expire(`otp:tries:${phone}`, OTP_TTL).get(`otp:code:${phone}`).exec();
  const tries = Number(res?.[0]?.[1] ?? 99);
  const saved = res?.[2]?.[1] as string | null;
  if (!saved) return fail(400, "otp_expired");
  if (tries > MAX_TRIES) {
    await redis.del(`otp:code:${phone}`);
    return fail(429, "too_many", { retryAfter: RESEND_AFTER });
  }
  if (!same(saved, hmac(phone, code))) return fail(400, "otp_wrong");
  // Whoever deletes it first wins, so one code gives one session.
  if ((await redis.del(`otp:code:${phone}`)) !== 1) return fail(400, "otp_expired");

  const [user] = await db.insert(t.users).values({ phone, lang }).onConflictDoUpdate({ target: t.users.phone, set: { lang } }).returning();
  if (user!.blocked) return fail(403, "blocked");
  return { tokens: await openSession({ userId: user!.id }), isNew: !user!.name };
}

type Subject = { userId: string } | { adminId: string };
const signAccess = (s: Subject, sid: string) =>
  new SignJWT({ sid }).setProtectedHeader({ alg: "HS256" }).setSubject("userId" in s ? s.userId : s.adminId).setAudience("userId" in s ? "app" : "admin").setIssuedAt().setExpirationTime(`${ACCESS_SEC}s`).sign(secret);

export async function openSession(s: Subject): Promise<AuthTokens> {
  const refreshToken = newToken();
  const days = "userId" in s ? 90 : 1;
  const [row] = await db.insert(t.sessions).values({ ...s, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + days * 86_400_000) }).returning({ id: t.sessions.id });
  return { accessToken: await signAccess(s, row!.id), refreshToken, expiresInSec: ACCESS_SEC };
}

export async function refresh(token: string, audience: "app" | "admin"): Promise<AuthTokens> {
  const h = hashToken(token);
  const next = newToken();
  const mine = audience === "app" ? sql`${t.sessions.userId} is not null` : sql`${t.sessions.adminId} is not null`;
  const [row] = await db.update(t.sessions).set({ tokenHash: hashToken(next), previousHash: h, rotatedAt: new Date() })
    .where(and(eq(t.sessions.tokenHash, h), gt(t.sessions.expiresAt, new Date()), mine)).returning();
  if (row) return { accessToken: await signAccess(row.userId ? { userId: row.userId } : { adminId: row.adminId! }, row.id), refreshToken: next, expiresInSec: ACCESS_SEC };

  const [old] = await db.select().from(t.sessions).where(and(eq(t.sessions.previousHash, h), mine));
  // An old token used again long after it was replaced means it was copied: end that session.
  if (old && Date.now() - old.rotatedAt.getTime() > 60_000) await db.delete(t.sessions).where(eq(t.sessions.id, old.id));
  return fail(401, "signed_out");
}

export const closeSession = (token: string) => db.delete(t.sessions).where(or(eq(t.sessions.tokenHash, hashToken(token)), eq(t.sessions.previousHash, hashToken(token))));

export async function readAccess(header: string | undefined, audience: "app" | "admin") {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { audience, algorithms: ["HS256"] });
    return { id: payload.sub!, sid: payload.sid as string };
  } catch {
    return null;
  }
}

export const hashPassword = (p: string) => hash(p, { memoryCost: 19_456, timeCost: 2, parallelism: 1 });
const DUMMY = hashPassword("no such person");

export async function adminLogin(emailIn: string, password: string, ip: string) {
  const email = emailIn.trim().toLowerCase();
  await limitOrThrow(`admin:ip:${placeOf(ip)}`, { limit: 20, windowSec: 900 });
  // Counted per address first, so a stranger cannot lock the owner out by guessing.
  await limitOrThrow(`admin:email:${placeOf(ip)}:${email}`, { limit: 8, windowSec: 900 });
  await limitOrThrow(`admin:email:${email}`, { limit: 100, windowSec: 900 });
  const [admin] = await db.select().from(t.admins).where(eq(t.admins.email, email));
  // Do the same work for an unknown email, so the answer time gives nothing away.
  const good = await verify(admin?.passwordHash ?? (await DUMMY), password);
  if (!admin || !good || !admin.active) return fail(401, "login_wrong");
  await db.update(t.admins).set({ lastLoginAt: new Date() }).where(eq(t.admins.id, admin.id));
  return openSession({ adminId: admin.id });
}

export async function changePassword(adminId: string, sid: string, current: string, next: string) {
  await limitOrThrow(`admin:pw:${adminId}`, { limit: 8, windowSec: 900 });
  const [admin] = await db.select().from(t.admins).where(eq(t.admins.id, adminId));
  if (!admin || !(await verify(admin.passwordHash, current))) return fail(400, "password_wrong");
  await db.update(t.admins).set({ passwordHash: await hashPassword(next), mustChangePassword: false }).where(eq(t.admins.id, adminId));
  await db.delete(t.sessions).where(and(eq(t.sessions.adminId, adminId), sql`${t.sessions.id} <> ${sid}`));
}
