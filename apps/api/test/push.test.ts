import type { AuthTokens, PushSettings, PushStats } from "@daraj/shared";
import { PERMISSIONS } from "@daraj/shared";
import { eq, isNotNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { decodeJwt, decodeProtectedHeader } from "jose";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createServer2 } from "node:http2";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { db, pool, t } from "../src/db";
import { closeQueues } from "../src/lib/queue";
import { redis } from "../src/lib/redis";
import { hashPassword } from "../src/services/auth";
import { notify } from "../src/services/notify";
import { deliverDue } from "../src/services/push";

/** Stand-ins for Google and Apple that keep what they are sent. */
type Fcm = { token: string; notification: { title: string; body: string }; data: Record<string, string>; android: { priority: string; ttl: string; notification: { channel_id: string; tag: string } } };
const fcm: { auth?: string; path?: string; message: Fcm }[] = [];
const apns: { path: string; headers: Record<string, unknown>; body: { aps: { alert: { title: string }; badge: number }; body: { link: string } } }[] = [];
let fcmSays: { status: number; body: object } = { status: 200, body: {} };
let apnsSays: { status: number; body: object } = { status: 200, body: {} };
let assertion = "";
const google = createServer((q, s) => {
  let b = "";
  q.on("data", (c) => { b += c; }).on("end", () => {
    s.setHeader("content-type", "application/json");
    if (q.url === "/token") { assertion = new URLSearchParams(b).get("assertion")!; return s.end(JSON.stringify({ access_token: "google-token" })); }
    fcm.push({ auth: q.headers.authorization, path: q.url, message: (JSON.parse(b) as { message: Fcm }).message });
    s.statusCode = fcmSays.status;
    s.end(JSON.stringify(fcmSays.body));
  });
});
const apple = createServer2((q, s) => {
  let b = "";
  q.on("data", (c) => { b += c; }).on("end", () => { apns.push({ path: q.url, headers: q.headers, body: JSON.parse(b) }); s.writeHead(apnsSays.status); s.end(apnsSays.status === 200 ? "" : JSON.stringify(apnsSays.body)); });
});
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
const ec = generateKeyPairSync("ec", { namedCurve: "P-256", privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;

const source = readFileSync(new URL("../src/routes/admin.ts", import.meta.url), "utf8");
const adminRouteList = [...source.matchAll(/app\.(get|post|put|patch|delete)\((["`])(.+?)\2/g)].flatMap(([, m, , p]) => (p!.includes("${key}") ? ["general", "market", "pricing"].map((k) => `PUT /settings/${k}`) : [`${m!.toUpperCase()} ${p}`]));

let app: FastifyInstance, boss: string;
async function call<T = Record<string, never>>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, token?: string, body?: unknown) {
  const r = await app.inject({ method, url, remoteAddress: `10.8.0.${n}`, headers: { ...(token && { authorization: `Bearer ${token}` }) }, payload: body as object });
  return { status: r.statusCode, text: r.body, body: (r.headers["content-type"]?.toString().includes("json") ? r.json() : null) as T };
}
let n = 0;
async function person(platform?: "android" | "ios", lang = "en") {
  const i = 10 + n++;
  const phone = `+974570010${i}`;
  await call("POST", "/auth/otp", undefined, { phone });
  const { tokens } = (await call<{ tokens: AuthTokens }>("POST", "/auth/verify", undefined, { phone, code: "123456" })).body;
  await call("PATCH", "/me", tokens.accessToken, { name: "Person", lang });
  const [u] = await db.select().from(t.users).where(eq(t.users.phone, phone));
  const push = platform === "ios" ? "ab".repeat(31) + String(i) : `fcm-token-${"x".repeat(80)}-${i}`;
  if (platform) expect((await call("PUT", "/me/device", tokens.accessToken, { platform, token: push })).status).toBe(200);
  return { id: u!.id, phone, tokens, token: tokens.accessToken, push };
}
const PRICE = { titleEn: "Bakery box", titleAr: "بوكس المخبوزات", shopEn: "Qamh Bakery", shopAr: "مخبز قمح", price: 2400, left: 3 };
const devices = (id: string) => db.select().from(t.devices).where(eq(t.devices.userId, id));
const waiting = () => db.select().from(t.notifications).where(isNotNull(t.notifications.pushAt));
const dueNow = () => db.update(t.notifications).set({ pushAt: new Date(Date.now() - 1_000) }).where(isNotNull(t.notifications.pushAt));

beforeAll(async () => {
  await new Promise<void>((r) => google.listen(4981, () => apple.listen(4982, r)));
  app = await buildApp();
  await redis.flushdb();
  await db.insert(t.admins).values({ name: "Boss", email: "boss@push.test", passwordHash: await hashPassword("long-enough-password"), role: "super_admin", permissions: [], mustChangePassword: false });
  boss = (await call<AuthTokens>("POST", "/admin/auth/login", undefined, { email: "boss@push.test", password: "long-enough-password" })).body.accessToken;
});
beforeEach(async () => {
  fcm.length = 0;
  apns.length = 0;
  fcmSays = apnsSays = { status: 200, body: {} };
  await db.update(t.notifications).set({ pushAt: null });
});
afterAll(async () => { await app.close(); await closeQueues(); await pool.end(); redis.disconnect(); google.close(); apple.close(); });

const BASE = { enabled: true, apnsKeyId: "ABCDE12345", apnsTeamId: "TEAM123456", apnsBundleId: "com.balncefood.daraj", apnsSandbox: false };
describe("push messages", () => {
  it("does not pile up notices before the keys are added", async () => {
    const p = await person("android");
    await notify(db, [p.id], "price", PRICE, "/home");
    expect(await deliverDue()).toBe(1);
    expect(await waiting()).toHaveLength(0);
    expect(fcm).toHaveLength(0);
  });
  it("takes the keys from the admin panel, refuses bad ones and never shows them again", async () => {
    expect((await call("PUT", "/admin/settings/push", boss, { ...BASE, fcmJson: "{}" })).status).toBe(400);
    expect((await call("PUT", "/admin/settings/push", boss, { ...BASE, apnsKey: rsa })).status).toBe(400);
    const r = await call<PushSettings>("PUT", "/admin/settings/push", boss, { ...BASE, fcmJson: JSON.stringify({ type: "service_account", project_id: "daraj-qatar", client_email: "push@daraj-qatar.iam.gserviceaccount.com", private_key: rsa }), apnsKey: ec });
    expect(r.body).toMatchObject({ fcmReady: true, apnsReady: true, fcmProject: "daraj-qatar" });
    expect(r.text + (await call("GET", "/admin/settings/push", boss)).text).not.toMatch(/PRIVATE KEY|[sS]ealed/);
    const [row] = await db.select().from(t.settings).where(eq(t.settings.key, "push"));
    expect(JSON.stringify(row)).not.toContain("PRIVATE KEY");
  });
  it("reaches Android in the person's own language, with the page to open", async () => {
    const [en, ar] = [await person("android"), await person("android", "ar")];
    await notify(db, [en.id, ar.id], "price", PRICE, "/offer/1");
    await deliverDue();
    expect(fcm).toHaveLength(2);
    const [a, b] = [fcm.find((x) => x.message.token === en.push)!, fcm.find((x) => x.message.token === ar.push)!];
    expect(a).toMatchObject({ auth: "Bearer google-token", path: "/v1/projects/daraj-qatar/messages:send", message: { notification: { title: "Bakery box is now QAR 24", body: "Qamh Bakery has 3 left." }, data: { link: "/offer/1" }, android: { priority: "HIGH", notification: { channel_id: "deals" } } } });
    expect(b.message.notification.title).toBe("وصل سعر بوكس المخبوزات إلى 24 ر.ق");
    expect(decodeJwt(assertion)).toMatchObject({ iss: "push@daraj-qatar.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/firebase.messaging" });
    // Delivered once, not again.
    expect(await deliverDue()).toBe(0);
  });
  it("reaches iPhone through Apple", async () => {
    const p = await person("ios");
    await notify(db, [p.id], "pickup_ending", { ...PRICE, until: "9:00 pm", code: "4821" }, "/order/1");
    await deliverDue();
    expect(apns).toHaveLength(1);
    expect(apns[0]).toMatchObject({ path: `/3/device/${p.push}`, headers: { "apns-topic": "com.balncefood.daraj", "apns-push-type": "alert", "apns-priority": "10" }, body: { aps: { alert: { title: "Pick up your bakery box before 9:00 pm" }, badge: 1 }, body: { link: "/order/1" } } });
    const jwt = String(apns[0]!.headers.authorization).slice(7);
    expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: "ES256", kid: "ABCDE12345" });
    expect(decodeJwt(jwt).iss).toBe("TEAM123456");
  });
  it("tries again when Google is down, and forgets a phone that removed the app", async () => {
    const p = await person("android");
    await notify(db, [p.id], "price", PRICE, null);
    fcmSays = { status: 503, body: { error: { status: "UNAVAILABLE" } } };
    await deliverDue();
    expect(await waiting()).toHaveLength(1);
    expect(await deliverDue()).toBe(0); // not before its time
    fcmSays = { status: 200, body: {} };
    await dueNow();
    await deliverDue();
    expect(fcm).toHaveLength(2);
    expect(fcm[0]!.message.android.notification.tag).toBe(fcm[1]!.message.android.notification.tag);
    expect(await waiting()).toHaveLength(0);

    fcmSays = { status: 404, body: { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } } };
    await notify(db, [p.id], "price", PRICE, null);
    await deliverDue();
    expect(await devices(p.id)).toHaveLength(0);
    expect(await waiting()).toHaveLength(0);
  });
  it("does not deliver a price that is long gone", async () => {
    const p = await person("android");
    await notify(db, [p.id], "price", PRICE, null);
    await db.update(t.notifications).set({ createdAt: new Date(Date.now() - 3_600_000) }).where(eq(t.notifications.userId, p.id));
    await deliverDue();
    expect(fcm).toHaveLength(0);
  });
  it("shares the work between servers without sending twice", async () => {
    const people = await Promise.all(Array.from({ length: 12 }, () => person("android")));
    await notify(db, people.map((p) => p.id), "price", PRICE, null);
    await Promise.all([deliverDue(), deliverDue(), deliverDue()]);
    expect(fcm).toHaveLength(12);
    expect(new Set(fcm.map((x) => x.message.token)).size).toBe(12);
  });
  it("stops at sign-out, and moves a shared phone to the new person", async () => {
    const [a, b] = [await person("android"), await person()];
    await call("PUT", "/me/device", b.token, { platform: "android", token: a.push });
    expect(await devices(a.id)).toHaveLength(0);
    expect(await devices(b.id)).toHaveLength(1);
    await call("POST", "/auth/logout", undefined, { refreshToken: b.tokens.refreshToken });
    expect(await devices(b.id)).toHaveLength(0);
    // Signing out works at once, not when the token runs out.
    expect((await call("GET", "/me", b.token)).status).toBe(401);
    expect((await call("PUT", "/me/device", b.token, { platform: "android", token: a.push })).status).toBe(401);
    expect((await call("PUT", "/me/device", a.token, { platform: "android", token: "short" })).status).toBe(400);
  });
  it("tests one phone and sends news only to people who asked for it", async () => {
    const [yes, no] = [await person("android"), await person("android")];
    await call("PATCH", "/me", yes.token, { alerts: { promos: true, quietNight: false } });
    const r = await call<{ ok: boolean }[]>("POST", "/admin/settings/push/test", boss, { phone: yes.phone });
    expect(r.body).toEqual([{ platform: "android", ok: true, detail: "" }]);
    expect((await call("POST", "/admin/settings/push/test", boss, { phone: (await person()).phone })).status).toBe(404);
    fcm.length = 0;
    const s = await call<{ people: number }>("POST", "/admin/push/send", boss, { titleEn: "National Day", titleAr: "اليوم الوطني", bodyEn: "More boxes today.", bodyAr: "بوكسات أكثر اليوم." });
    expect(s.body.people).toBe(1);
    await deliverDue();
    expect(fcm.map((x) => x.message.token)).toEqual([yes.push]);
    expect(fcm[0]!.message.notification).toEqual({ title: "National Day", body: "More boxes today." });
    expect(no.push).not.toBe(yes.push);
    const st = (await call<PushStats>("GET", "/admin/settings/push/stats", boss)).body;
    expect(st.sent).toBeGreaterThan(10);
    expect(st.promoPeople).toBe(1);
  });
});

describe("what each admin may do", () => {
  const id = crypto.randomUUID();
  /** Every admin route, and the permission it needs. */
  const ROUTES: [(typeof PERMISSIONS)[number] | "super", "GET" | "POST" | "PUT" | "PATCH" | "DELETE", string][] = [
    ["shops", "GET", "shops"], ["shops", "GET", `shops/${id}`], ["shops", "PATCH", `shops/${id}`], ["offers", "GET", "offers"], ["offers", "PATCH", `offers/${id}`], ["orders", "GET", "orders"], ["orders", "POST", `orders/${id}/refund`],
    ["complaints", "GET", "complaints"], ["complaints", "POST", `complaints/${id}/resolve`], ["complaints", "POST", `shops/${id}/reopen-offers`], ["payouts", "GET", "payouts"], ["payouts", "GET", "payouts.csv"], ["payouts", "POST", "payouts/sent"], ["customers", "GET", "customers"], ["customers", "PATCH", `customers/${id}`],
    ...(["settings", "settings/otp", "settings/otp/log", "settings/push", "settings/push/stats", "areas", "admins", "audit"].map((p) => ["super", "GET", p]) as ["super", "GET", string][]),
    ...(["general", "market", "pricing", "otp", "push", "signin"].map((p) => ["super", "PUT", `settings/${p}`]) as ["super", "PUT", string][]),
    ["super", "POST", "settings/otp/test"], ["super", "POST", "settings/push/test"], ["super", "POST", "push/send"], ["super", "POST", "areas"], ["super", "PUT", `areas/${id}`], ["super", "DELETE", `areas/${id}`], ["super", "POST", "admins"], ["super", "PATCH", `admins/${id}`],
  ];
  it("lists every route there is", () => {
    // Read from the source, so a new route cannot be added without a rule here.
    const listed = new Set(ROUTES.map(([, m, p]) => `${m} /${p.replace(id, ":id")}`));
    const open = ["POST /auth/login", "POST /auth/refresh", "POST /auth/logout", "GET /me", "POST /me/password", "GET /today", "GET /files/:id"];
    expect(adminRouteList.filter((r) => !listed.has(r) && !open.includes(r))).toEqual([]);
    expect(adminRouteList.length).toBe(listed.size + open.length);
  });
  it.each([...PERMISSIONS])("an admin with only '%s' is refused everywhere else", async (own) => {
    const email = `${own}@push.test`;
    await db.insert(t.admins).values({ name: own, email, passwordHash: await hashPassword("long-enough-password"), role: "admin", permissions: [own], mustChangePassword: false });
    await redis.flushdb();
    const token = (await call<AuthTokens>("POST", "/admin/auth/login", undefined, { email, password: "long-enough-password" })).body.accessToken;
    for (const [need, m, p] of ROUTES) {
      const s = (await call(m, `/admin/${p}`, token, m === "GET" ? undefined : {})).status;
      if (need === own) expect([p, s === 403 || s === 401]).toEqual([p, false]);
      else expect([m, p, s]).toEqual([m, p, 403]);
    }
  });
  it("shuts out an admin the moment they are turned off, and one with a first password from everything", async () => {
    const [x] = await db.insert(t.admins).values({ name: "New", email: "new@push.test", passwordHash: await hashPassword("long-enough-password"), role: "super_admin", permissions: [], mustChangePassword: true }).returning();
    const token = (await call<AuthTokens>("POST", "/admin/auth/login", undefined, { email: "new@push.test", password: "long-enough-password" })).body.accessToken;
    for (const [, m, p] of [...ROUTES, ["", "GET", "today"] as const]) expect([p, (await call(m, `/admin/${p}`, token, m === "GET" ? undefined : {})).status]).toEqual([p, 403]);
    await call("PATCH", `/admin/admins/${x!.id}`, boss, { active: false });
    expect((await call("GET", "/admin/me", token)).status).toBe(401);
  });
});
