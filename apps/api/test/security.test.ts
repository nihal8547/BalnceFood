import type { AuthTokens, MyShop, OrderView } from "@daraj/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { config } from "../src/config";
import { db, pool, t } from "../src/db";
import { clearBlocks, placeOf } from "../src/lib/guard";
import { closeQueues } from "../src/lib/queue";
import { take, takeHere } from "../src/lib/rateLimit";
import { redis } from "../src/lib/redis";
import { hashPassword } from "../src/services/auth";

let app: FastifyInstance;
let sara: string, eve: string, owner: string, offer: string, shop: string, area: string, boss: string;
type Opt = { token?: string; body?: unknown; ip?: string; headers?: Record<string, string> };
async function call<T = Record<string, never>>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, o: Opt = {}) {
  const r = await app.inject({ method, url, remoteAddress: o.ip ?? "10.9.0.1", headers: { ...(o.token && { authorization: `Bearer ${o.token}` }), ...o.headers }, payload: o.body as object });
  return { status: r.statusCode, headers: r.headers, text: r.body, body: (r.headers["content-type"]?.toString().includes("json") ? r.json() : null) as T };
}
const signIn = async (phone: string) => {
  await call("POST", "/auth/otp", { body: { phone } });
  const token = (await call<{ tokens: AuthTokens }>("POST", "/auth/verify", { body: { phone, code: "123456" } })).body.tokens.accessToken;
  await call("PATCH", "/me", { token, body: { name: "Person", areaId: area } });
  return token;
};
const at = (m: number) => new Date(Date.now() + m * 60_000);

beforeAll(async () => {
  app = await buildApp();
  await redis.flushdb();
  area = (await db.insert(t.areas).values({ nameEn: "Safe", nameAr: "آمن", cityEn: "Doha", cityAr: "الدوحة", lat: 25.2, lng: 51.5 }).returning())[0]!.id;
  [sara, eve, owner] = [await signIn("+97456100001"), await signIn("+97456100002"), await signIn("+97456100003")];
  shop = (await call<MyShop>("POST", "/my-shop", { token: owner, body: { name: "Safe Shop", kind: "bakery", crNumber: "10101010", licenceNumber: "20202020", iban: "QA58DOHB00001234567890ABCDEFG", areaId: area, address: "King Road" } })).body.id;
  await db.update(t.shops).set({ status: "approved" }).where(eq(t.shops.id, shop));
  offer = (await db.insert(t.offers).values({ shopId: shop, titleEn: "Box", titleAr: "بوكس", contentsEn: "Food", contentsAr: "طعام", icon: "bread", category: "bakery", veg: true, usualPrice: 4000, prices: [3000, 2000], stepMinutes: 30, qtyTotal: 9, qtyLeft: 9, madeAt: at(-200), eatBefore: at(200), startsAt: at(-5), pickupEnd: at(100) }).returning())[0]!.id;
  await db.insert(t.admins).values({ name: "Boss", email: "boss@safe.test", passwordHash: await hashPassword("long-enough-password"), role: "super_admin", permissions: [], mustChangePassword: false });
  boss = (await call<AuthTokens>("POST", "/admin/auth/login", { body: { email: "boss@safe.test", password: "long-enough-password" } })).body.accessToken;
});
beforeEach(clearBlocks);
afterAll(async () => { await app.close(); await closeQueues(); await pool.end(); redis.disconnect(); });

describe("one person cannot reach another's things", () => {
  it("guards every order route by its owner", async () => {
    const o = (await call<OrderView>("POST", "/orders", { token: sara, body: { offerId: offer, qty: 1 } })).body;
    const tries: ["GET" | "POST" | "PATCH", string, object?][] = [["GET", ""], ["PATCH", "", { qty: 2 }], ["POST", "/pay", { method: "naps" }], ["POST", "/collected"], ["POST", "/rating", { stars: 1 }], ["POST", "/complaint", { reason: "closed" }]];
    for (const [m, p, body] of tries) expect([p, (await call(m, `/orders/${o.id}${p}`, { token: eve, body })).status >= 400]).toEqual([p, true]);
    await call("POST", `/orders/${o.id}/cancel`, { token: eve });
    expect((await call<OrderView>("GET", `/orders/${o.id}`, { token: sara })).body).toMatchObject({ status: "held", qty: 1 });
  });
  it("asks for a sign-in on every private route, and for an admin on every admin route", async () => {
    const id = crypto.randomUUID();
    for (const p of ["/me", "/home", "/offers", `/offers/${id}`, "/orders", `/orders/${id}`, "/notifications", "/saved-shops", "/my-shop", "/my-shop/today", "/my-shop/orders", "/my-shop/earnings"]) expect([p, (await call("GET", p)).status]).toEqual([p, 401]);
    for (const p of ["today", "shops", `shops/${id}`, "offers", "orders", "complaints", "payouts", "payouts.csv", "customers", "settings", "settings/otp", "settings/otp/log", "settings/push", "settings/push/stats", "areas", "admins", "audit"]) {
      expect([p, (await call("GET", `/admin/${p}`)).status]).toEqual([p, 401]);
      // A customer's or a shop's token is worth nothing here.
      expect([p, (await call("GET", `/admin/${p}`, { token: owner })).status]).toEqual([p, 401]);
    }
    expect((await call("GET", "/me", { token: boss })).status).toBe(401);
  });
  it("refuses made-up tokens", async () => {
    const me = (await call<{ id: string }>("GET", "/me", { token: sara })).body.id;
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const none = `${b64({ alg: "none" })}.${b64({ sub: me, aud: "app", sid: "x", exp: 9_999_999_999 })}.`;
    const forged = await new SignJWT({ sid: "x" }).setProtectedHeader({ alg: "HS256" }).setSubject(me).setAudience("app").setExpirationTime("1h").sign(new TextEncoder().encode("w".repeat(64)));
    for (const token of [none, forged, "nonsense"]) expect((await call("GET", "/me", { token })).status).toBe(401);
  });
  it("ignores fields people are not meant to set", async () => {
    await call("PATCH", "/me", { token: eve, body: { name: "Eve", blocked: false, savedTotal: 999_999, role: "super_admin" } });
    await call("PATCH", "/my-shop", { token: owner, body: { status: "approved", commissionPct: 0, licenceOkAt: "2020-01-01", remindDaily: false } });
    const [s] = await db.select().from(t.shops).where(eq(t.shops.id, shop));
    expect(s!.commissionPct).toBeNull();
    expect(s!.licenceOkAt).toBeNull();
    const o = await call<OrderView>("POST", "/orders", { token: eve, body: { offerId: offer, qty: 1, price: 1, unitPrice: 1, total: 1 } });
    expect(o.body.unitPrice).toBe(3000);
  });
});

describe("bad input", () => {
  it("treats code in text as text", async () => {
    for (const q of ["' or 1=1 --", "%", "_", "\\", "'; drop table users; --"]) {
      expect((await call("GET", `/offers?q=${encodeURIComponent(q)}`, { token: sara })).status).toBe(200);
      expect((await call("GET", `/admin/customers?q=${encodeURIComponent(q)}`, { token: boss })).status).toBe(200);
    }
    expect((await call("GET", "/me", { token: sara })).status).toBe(200);
  });
  it("refuses wrong ids, huge bodies and files that are not pictures", async () => {
    expect((await call("GET", "/orders/1%20or%201=1", { token: sara })).status).toBe(400);
    expect((await call("POST", "/orders", { token: sara, body: { offerId: offer, qty: -1 } })).status).toBe(400);
    expect((await call("PATCH", "/me", { token: sara, body: { name: "x".repeat(400_000) } })).status).toBe(413);
    const form = (bytes: string, type: string) => ({ headers: { "content-type": "multipart/form-data; boundary=zz" }, body: `--zz\r\ncontent-disposition: form-data; name="file"; filename="a.png"\r\ncontent-type: ${type}\r\n\r\n${bytes}\r\n--zz--\r\n` });
    expect((await call("POST", "/files?kind=shop", { token: sara, ...form("<svg onload=alert(1)>   ", "image/png") })).status).toBe(400);
  });
  it("never tells what went wrong inside", async () => {
    const r = await call("POST", "/auth/otp", { headers: { "content-type": "application/json" }, body: "{broken" });
    expect(r.status).toBe(400);
    expect(r.text).not.toMatch(/SyntaxError|node_modules|at /);
    expect(r.headers["x-powered-by"]).toBeUndefined();
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("floods", () => {
  it("counts a whole IPv6 home as one address", () => {
    expect(placeOf("2001:db8:1:2:aaaa::1")).toBe(placeOf("2001:db8:1:2:ffff:1:2:3"));
    expect(placeOf("2001:db8:1:2::1")).not.toBe(placeOf("2001:db8:1:3::1"));
    expect(placeOf("::ffff:1.2.3.4")).toBe("1.2.3.4");
  });
  it("slows an address down, then shuts it out, and leaves everyone else alone", async () => {
    const ip = "203.0.113.7";
    const usual = config.RATE_IP;
    config.RATE_IP = 300;
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push(...(await Promise.all(Array.from({ length: 50 }, () => call("GET", "/config", { ip })))).map((r) => r.status));
    expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(320);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(200);
    const shut = await call("GET", "/config", { ip });
    expect(shut.status).toBe(429);
    expect(Number(shut.headers["retry-after"])).toBeGreaterThan(60);
    expect((await call("GET", "/config", { ip: "203.0.113.8" })).status).toBe(200);
    config.RATE_IP = usual;
  });
  it("keeps counting while Redis is away", () => {
    const r = Array.from({ length: 12 }, () => takeHere("test-key", { limit: 10, windowSec: 60 }).ok);
    expect(r.filter(Boolean).length).toBe(10);
  });
  it("caps codes for each address, each phone and everyone together", async () => {
    const send = (phone: string, ip: string) => call("POST", "/auth/otp", { ip, body: { phone } }).then((r) => r.status);
    const same = [];
    for (let i = 0; i < 25; i++) same.push(await send(`+974562000${10 + i}`, "198.51.100.1"));
    expect(same.filter((s) => s === 200).length).toBe(20);
    const phone = "+97456300001";
    const one = [];
    for (let i = 0; i < 7; i++) { await redis.del(`otp:wait:${phone}`); one.push(await send(phone, `198.51.100.${10 + i}`)); }
    expect(one.filter((s) => s === 200).length).toBe(5);
    await take("otp:all", { limit: config.OTP_PER_HOUR, windowSec: 3600 }, 900);
    let ok = 0;
    for (let i = 0; i < 130; i++) if ((await send(`+9745640${1000 + i}`, `192.0.2.${i}`)) === 200) ok++;
    expect(ok).toBeLessThan(110);
    await redis.del("rl:otp:all");
  });
  it("does not let a stranger lock the owner out of the admin panel", async () => {
    const login = (password: string, ip: string) => call("POST", "/admin/auth/login", { ip, body: { email: "boss@safe.test", password } }).then((r) => r.status);
    for (let i = 0; i < 12; i++) await login("wrong-password", "198.51.100.77");
    expect(await login("long-enough-password", "198.51.100.77")).toBe(429);
    expect(await login("long-enough-password", "198.51.100.78")).toBe(200);
  });
});
