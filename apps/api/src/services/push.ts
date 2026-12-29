import type { PushSettings, PushStats } from "@daraj/shared";
import { and, count, desc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { importPKCS8, SignJWT } from "jose";
import { connect, type ClientHttp2Session } from "node:http2";
import { config } from "../config";
import { db, t } from "../db";
import { open, seal } from "../lib/crypto";
import { fail } from "../lib/errors";
import { redis } from "../lib/redis";
import { getSetting, saveSetting, type PushConfig } from "../lib/settings";
import { addDays, dayKey } from "../lib/time";
import { pushText, type PushText } from "./notify";

/**
 * Push messages to phones: Android through Firebase (FCM), iPhone straight through Apple (APNs).
 * A notice is first a row in the database, written together with whatever caused it. This file then delivers the rows that are due,
 * so nothing is lost if a server stops, nothing is sent for a change that was undone, and several servers can share the work.
 */
type Device = typeof t.devices.$inferSelect;
type Result = { state: "sent" } | { state: "gone" | "failed" | "later"; detail: string };
const BATCH = 500;
const MAX_TRIES = 6;

/* ---------- phones ---------- */
export async function addDevice(userId: string, sessionId: string, platform: "android" | "ios", token: string) {
  const v = { userId, sessionId, platform, token, seenAt: new Date() };
  await db.transaction(async (tx) => {
    // A phone has one owner at a time, and a sign-in has one phone.
    await tx.delete(t.devices).where(and(eq(t.devices.sessionId, sessionId), ne(t.devices.token, token)));
    await tx.insert(t.devices).values(v).onConflictDoUpdate({ target: t.devices.token, set: v });
    const keep = tx.select({ id: t.devices.id }).from(t.devices).where(eq(t.devices.userId, userId)).orderBy(desc(t.devices.seenAt)).limit(10);
    await tx.delete(t.devices).where(and(eq(t.devices.userId, userId), notInArray(t.devices.id, keep)));
  });
}
export const removeDevice = (sessionId: string) => db.delete(t.devices).where(eq(t.devices.sessionId, sessionId));

/* ---------- Android ---------- */
type Service = { project_id: string; client_email: string; private_key: string };
let google: { key: string; token: string; until: number } | null = null;
async function googleToken(cfg: PushConfig) {
  if (google && google.key === cfg.fcmSealed && google.until > Date.now()) return google.token;
  const s = JSON.parse(open(cfg.fcmSealed!) ?? "null") as Service | null;
  if (!s) throw new Error("The saved Firebase key cannot be read. Add it again.");
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" }).setProtectedHeader({ alg: "RS256" }).setIssuer(s.client_email).setAudience("https://oauth2.googleapis.com/token").setIssuedAt().setExpirationTime("1h").sign(await importPKCS8(s.private_key, "RS256"));
  const r = await fetch(config.GOOGLE_TOKEN_URL, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }), signal: AbortSignal.timeout(10_000) });
  const data = (await r.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!r.ok || !data.access_token) throw new Error(`Google sign-in: ${data.error_description ?? data.error ?? r.status}`);
  google = { key: cfg.fcmSealed!, token: data.access_token, until: Date.now() + 50 * 60_000 };
  return google.token;
}
async function toAndroid(cfg: PushConfig, d: Device, m: PushText, id: string): Promise<Result> {
  const access = await googleToken(cfg);
  const r = await fetch(`${config.FCM_URL}/v1/projects/${encodeURIComponent(cfg.fcmProject)}/messages:send`, {
    method: "POST", signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
    body: JSON.stringify({ message: { token: d.token, notification: { title: m.title, body: m.body }, data: { link: m.link, id, tag: id }, android: { priority: "HIGH", ttl: `${m.ttlSec}s`, notification: { channel_id: m.channel, tag: id, default_sound: true } } } }),
  });
  if (r.ok) return { state: "sent" };
  const e = ((await r.json().catch(() => ({}))) as { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } }).error;
  const code = e?.details?.find((x) => x.errorCode)?.errorCode ?? e?.status ?? "";
  const detail = `Firebase ${r.status} ${code} ${e?.message ?? ""}`.trim().slice(0, 300);
  if (code === "UNREGISTERED" || (r.status === 400 && /registration token/i.test(e?.message ?? ""))) return { state: "gone", detail };
  if (r.status === 401) google = null;
  return { state: r.status === 401 || r.status === 429 || r.status >= 500 ? "later" : "failed", detail };
}

/* ---------- iPhone ---------- */
let apple: { key: string; token: string; until: number } | null = null;
let line: { host: string; session: ClientHttp2Session } | null = null;
async function appleToken(cfg: PushConfig) {
  const key = `${cfg.apnsSealed}|${cfg.apnsKeyId}|${cfg.apnsTeamId}`;
  if (apple && apple.key === key && apple.until > Date.now()) return apple.token;
  const pem = open(cfg.apnsSealed!);
  if (!pem) throw new Error("The saved Apple key cannot be read. Add it again.");
  const token = await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: cfg.apnsKeyId }).setIssuer(cfg.apnsTeamId).setIssuedAt().sign(await importPKCS8(pem, "ES256"));
  apple = { key, token, until: Date.now() + 40 * 60_000 };
  return token;
}
function appleLine(cfg: PushConfig) {
  const host = config.APNS_URL || (cfg.apnsSandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
  if (line && line.host === host && !line.session.closed && !line.session.destroyed) return line.session;
  line?.session.close();
  const session = connect(host);
  session.on("error", () => session.destroy());
  session.setTimeout(5 * 60_000, () => session.close());
  session.unref();
  line = { host, session };
  return session;
}
async function toApple(cfg: PushConfig, d: Device, m: PushText, id: string, badge: number): Promise<Result> {
  const token = await appleToken(cfg);
  const { status, text } = await new Promise<{ status: number; text: string }>((done, bad) => {
    const req = appleLine(cfg).request({
      ":method": "POST", ":path": `/3/device/${d.token}`, authorization: `bearer ${token}`, "apns-topic": cfg.apnsBundleId, "apns-push-type": "alert", "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + m.ttlSec), "apns-collapse-id": id,
    });
    let status = 0;
    let text = "";
    req.setEncoding("utf8").setTimeout(10_000, () => req.destroy(new Error("No answer from Apple")));
    req.on("response", (h) => { status = h[":status"] ?? 0; }).on("data", (c: string) => { text += c; }).on("end", () => done({ status, text })).on("error", bad);
    // `body` is where the app looks for our own values.
    req.end(JSON.stringify({ aps: { alert: { title: m.title, body: m.body }, sound: "default", badge, "thread-id": m.channel }, body: { link: m.link, id } }));
  });
  if (status === 200) return { state: "sent" };
  let reason = "";
  try { reason = (JSON.parse(text) as { reason?: string }).reason ?? ""; } catch { /* no reason given */ }
  const detail = `Apple ${status} ${reason}`.trim();
  // Only a phone that removed the app is forgotten. A wrong app id or key must not empty the list.
  if (status === 410) return { state: "gone", detail };
  if (/ProviderToken/.test(reason)) apple = null;
  return { state: status === 0 || status === 429 || status >= 500 || reason === "ExpiredProviderToken" ? "later" : "failed", detail };
}

/* ---------- sending ---------- */
const ready = (cfg: PushConfig, p: Device["platform"]) => cfg.enabled && !!(p === "android" ? cfg.fcmSealed : cfg.apnsSealed);
async function send(cfg: PushConfig, d: Device, m: PushText, id: string, badge: number): Promise<Result> {
  try {
    const r = await (d.platform === "android" ? toAndroid(cfg, d, m, id) : toApple(cfg, d, m, id, badge));
    if (r.state === "gone") await db.delete(t.devices).where(eq(t.devices.id, d.id));
    return r;
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    return { state: "later", detail: err.cause?.code ?? err.message };
  }
}
async function note(tally: Record<string, number>, error: string | null) {
  const { timezone } = await getSetting("market");
  const key = `push:day:${dayKey(new Date(), timezone)}`;
  const m = redis.multi();
  for (const [k, n] of Object.entries(tally)) if (n) m.hincrby(key, k, n);
  m.expire(key, 9 * 86_400);
  if (error) m.set("push:error", JSON.stringify({ at: Date.now(), detail: error }), "EX", 7 * 86_400);
  await m.exec().catch(() => null);
}
/** Runs a few dozen at a time. */
async function each<T>(list: T[], work: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(40, list.length) }, async () => { while (i < list.length) await work(list[i++]!); }));
}

/** Delivers one batch of notices that are due. Returns how many there were. */
export async function deliverDue(): Promise<number> {
  // The row is lent to this server for three minutes. If the server stops half way, another one picks it up.
  const rows = await db.update(t.notifications).set({ pushAt: sql`now() + interval '3 minutes'`, pushTries: sql`${t.notifications.pushTries} + 1` })
    .where(inArray(t.notifications.id, db.select({ id: t.notifications.id }).from(t.notifications).where(sql`${t.notifications.pushAt} <= now()`).orderBy(t.notifications.pushAt).limit(BATCH).for("update", { skipLocked: true }))).returning();
  if (!rows.length) return 0;
  const ids = [...new Set(rows.map((r) => r.userId))];
  const [cfg, market, phones, unread] = await Promise.all([
    getSetting("push"), getSetting("market"),
    db.select({ d: t.devices, lang: t.users.lang }).from(t.devices).innerJoin(t.users, eq(t.users.id, t.devices.userId)).where(and(inArray(t.devices.userId, ids), eq(t.users.blocked, false))),
    db.select({ id: t.notifications.userId, n: count() }).from(t.notifications).where(and(inArray(t.notifications.userId, ids), isNull(t.notifications.readAt))).groupBy(t.notifications.userId),
  ]);
  const badge = new Map(unread.map((u) => [u.id, u.n]));
  const done: string[] = [];
  const again: { id: string; tries: number }[] = [];
  const tally = { sent: 0, failed: 0, gone: 0 };
  let error: string | null = null;
  await each(rows, async (n) => {
    let retry = false;
    for (const { d, lang } of phones.filter((p) => p.d.userId === n.userId && ready(cfg, p.d.platform))) {
      const m = pushText(n.kind, n.params, n.link, lang, market);
      const left = m ? m.ttlSec - (Date.now() - n.createdAt.getTime()) / 1000 : 0;
      if (!m || left < 5) continue; // Too late to be of any use.
      const r = await send(cfg, d, { ...m, ttlSec: Math.round(left) }, n.id, badge.get(n.userId) ?? 1);
      if (r.state === "sent") tally.sent++;
      else if (r.state === "gone") tally.gone++;
      else {
        error = r.detail;
        if (r.state === "later" && n.pushTries < MAX_TRIES) retry = true;
        else tally.failed++;
      }
    }
    if (retry) again.push({ id: n.id, tries: n.pushTries });
    else done.push(n.id);
  });
  if (done.length) await db.update(t.notifications).set({ pushAt: null }).where(inArray(t.notifications.id, done));
  // 5, 10, 20... seconds. A phone that already got it only sees it replaced, because the notice keeps its id.
  for (const a of again) await db.update(t.notifications).set({ pushAt: new Date(Date.now() + 5_000 * 2 ** (a.tries - 1)) }).where(eq(t.notifications.id, a.id));
  await note(tally, error);
  return rows.length;
}

/** Looks for new notices every second and a half. */
export function startPush() {
  let on = true;
  let wake = () => {};
  const run = (async () => {
    while (on) {
      const n = await deliverDue().catch((e: Error) => (console.error("push", e.message), 0));
      if (on && n < BATCH) await new Promise<void>((r) => { wake = r; setTimeout(r, 1_500); });
    }
  })();
  return async () => { on = false; wake(); await run; line?.session.close(); };
}

/* ---------- admin ---------- */
export async function pushSettings(): Promise<PushSettings> {
  const { fcmSealed, apnsSealed, ...rest } = await getSetting("push");
  return { ...rest, fcmReady: !!fcmSealed && open(fcmSealed) !== null, apnsReady: !!apnsSealed && open(apnsSealed) !== null };
}
export type PushInput = { enabled: boolean; fcmJson?: string; apnsKey?: string; apnsKeyId: string; apnsTeamId: string; apnsBundleId: string; apnsSandbox: boolean };
export async function savePush({ fcmJson, apnsKey, ...rest }: PushInput) {
  const next = { ...(await getSetting("push")), ...rest };
  if (fcmJson) {
    let s: Partial<Service> = {};
    try { s = JSON.parse(fcmJson) as Partial<Service>; await importPKCS8(s.private_key!, "RS256"); } catch { return fail(400, "push_key"); }
    if (!s.project_id || !/^[a-z0-9-]{4,40}$/.test(s.project_id) || !s.client_email) return fail(400, "push_key");
    Object.assign(next, { fcmProject: s.project_id, fcmEmail: s.client_email, fcmSealed: seal(JSON.stringify({ project_id: s.project_id, client_email: s.client_email, private_key: s.private_key })) });
  }
  if (apnsKey) {
    try { await importPKCS8(apnsKey, "ES256"); } catch { return fail(400, "push_key"); }
    next.apnsSealed = seal(apnsKey);
  }
  await saveSetting("push", next);
}
export async function pushStats(): Promise<PushStats> {
  const { timezone } = await getSetting("market");
  const today = dayKey(new Date(), timezone);
  const [days, phones, [promos], err] = await Promise.all([
    Promise.all([0, 1, 2, 3, 4, 5, 6].map((n) => redis.hgetall(`push:day:${addDays(today, -n)}`))),
    db.select({ p: t.devices.platform, n: count() }).from(t.devices).groupBy(t.devices.platform),
    db.select({ n: count() }).from(t.users).where(and(eq(t.users.alertPromos, true), eq(t.users.blocked, false))),
    redis.get("push:error"),
  ]);
  const sum = (k: string) => days.reduce((a, d) => a + Number(d[k] ?? 0), 0);
  return { android: phones.find((x) => x.p === "android")?.n ?? 0, ios: phones.find((x) => x.p === "ios")?.n ?? 0, sent: sum("sent"), failed: sum("failed"), gone: sum("gone"), promoPeople: promos!.n, lastError: err ? (JSON.parse(err) as { detail: string }).detail : null };
}
/** Sends one message right away to every phone of one person, and says what happened to each. */
export async function testPush(phone: string, m: Pick<PushText, "title" | "body">) {
  const cfg = await getSetting("push");
  const list = (await db.select({ d: t.devices }).from(t.devices).innerJoin(t.users, eq(t.users.id, t.devices.userId)).where(eq(t.users.phone, phone))).map((x) => x.d);
  if (!list.length) return fail(404, "no_devices");
  const usable = list.filter((d) => ready(cfg, d.platform));
  if (!usable.length) return fail(400, "push_off");
  const results = await Promise.all(usable.map(async (d) => ({ platform: d.platform, ...(await send(cfg, d, { ...m, link: "/notifications", channel: "news", ttlSec: 600 }, crypto.randomUUID(), 1)) })));
  await note({ sent: results.filter((r) => r.state === "sent").length }, null);
  return results.map((r) => ({ platform: r.platform, ok: r.state === "sent", detail: r.state === "sent" ? "" : r.detail }));
}
/** News for everyone who asked for it. People with quiet nights are left out at night. */
export async function broadcast(v: { titleEn: string; titleAr: string; bodyEn: string; bodyAr: string }, quiet: boolean) {
  const r = await db.execute(sql`insert into ${t.notifications} (user_id, kind, params, link) select ${t.users.id}, 'promo', ${JSON.stringify(v)}::jsonb, '/home' from ${t.users} where ${t.users.alertPromos} and not ${t.users.blocked} ${quiet ? sql`and not ${t.users.quietNight}` : sql``}`);
  return r.rowCount ?? 0;
}
