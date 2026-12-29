import type { AdminComplaint, AppConfig, AuthTokens, OrderView, PayoutRow } from "@daraj/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { db, pool, t } from "../src/db";
import { sendOtp } from "../src/lib/otpProvider";
import { closeQueues, startWorkers } from "../src/lib/queue";
import { redis } from "../src/lib/redis";
import { DEFAULTS, saveSetting } from "../src/lib/settings";
import { offerTimes, postOffer } from "../src/services/shop";
import { closeDay } from "../src/services/admin";
import { hashPassword } from "../src/services/auth";
import { tick } from "../src/services/clock";
import { dayKey } from "../src/lib/time";

let app: FastifyInstance;
let shopId: string;
let areaId: string;
const min = (n: number) => new Date(Date.now() + n * 60_000);

type Opt = { token?: string; body?: object; lang?: string };
async function call<T = Record<string, unknown>>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, o: Opt = {}) {
  const r = await app.inject({ method, url, headers: { ...(o.token && { authorization: `Bearer ${o.token}` }), "accept-language": o.lang ?? "en" }, payload: o.body });
  return { status: r.statusCode, headers: r.headers, text: r.body, body: (r.headers["content-type"]?.toString().includes("json") ? r.json() : null) as T };
}
let n = 0;
async function signIn(phone = `+974${String(55_000_000 + n++)}`) {
  await redis.del(`otp:wait:${phone}`, `rl:otp:ip:127.0.0.1`, "rl:otpv:ip:127.0.0.1");
  expect((await call("POST", "/auth/otp", { body: { phone } })).status).toBe(200);
  const r = await call<{ tokens: AuthTokens }>("POST", "/auth/verify", { body: { phone, code: "123456" } });
  expect(r.status).toBe(200);
  const token = r.body.tokens.accessToken;
  await call("PATCH", "/me", { token, body: { name: "Test Person", areaId } });
  return { token, refresh: r.body.tokens.refreshToken, phone };
}
const addOffer = async (qty: number, extra: Partial<typeof t.offers.$inferInsert> = {}) => {
  const [o] = await db.insert(t.offers).values({ shopId, titleEn: "Bakery box", titleAr: "بوكس", contentsEn: "Food", contentsAr: "طعام", icon: "fatayer", category: "bakery", veg: true, usualPrice: 4800, prices: [3200, 2800, 2400, 2000], stepMinutes: 30, qtyTotal: qty, qtyLeft: qty, madeAt: min(-200), eatBefore: min(200), startsAt: min(-70), pickupEnd: min(80), ...extra }).returning();
  await redis.del("cache:live-offers");
  return o!.id;
};
const stock = async (id: string) => (await db.select().from(t.offers).where(eq(t.offers.id, id)))[0]!.qtyLeft;
const buy = async (token: string, offerId: string, qty = 1) => {
  const h = await call<OrderView>("POST", "/orders", { token, body: { offerId, qty } });
  expect(h.status).toBe(200);
  const p = await call<OrderView>("POST", `/orders/${h.body.id}/pay`, { token, body: { method: "naps" } });
  expect(p.status).toBe(200);
  return p.body;
};
let ownerToken: string;
let superToken: string;
const adminToken = async (email: string, password: string) => (await call<AuthTokens>("POST", "/admin/auth/login", { body: { email, password } })).body.accessToken;

beforeAll(async () => {
  app = await buildApp();
  const [a] = await db.insert(t.areas).values({ nameEn: "Al Sadd", nameAr: "السد", cityEn: "Doha", cityAr: "الدوحة", lat: 25.285, lng: 51.499 }).returning();
  areaId = a!.id;
  const owner = await signIn("+97450000001");
  ownerToken = owner.token;
  const [u] = await db.select().from(t.users).where(eq(t.users.phone, owner.phone));
  const [s] = await db.insert(t.shops).values({ ownerId: u!.id, nameEn: "Qamh Bakery", nameAr: "مخبز قمح", kind: "bakery", areaId, lat: 25.2896, lng: 51.5019, phone: owner.phone, crNumber: "1010", licenceNumber: "2020", iban: "SA0380000000608010167519", status: "approved", licenceOkAt: new Date(), ibanOkAt: new Date() }).returning();
  shopId = s!.id;
  const passwordHash = await hashPassword("super-password-1");
  // The other test files share this database, and their admins must not count here.
  await db.update(t.admins).set({ active: false });
  await db.insert(t.admins).values([
    { email: "super@example.com", name: "Super", role: "super_admin", passwordHash },
    { email: "staff@example.com", name: "Staff", role: "admin", permissions: ["orders"], passwordHash },
  ]);
  superToken = await adminToken("super@example.com", "super-password-1");
});
afterAll(async () => {
  await app.close();
  await closeQueues();
  await pool.end();
  redis.disconnect();
});

describe("signing in", () => {
  it("limits guesses and uses each code once", async () => {
    const phone = "+97455990001";
    await call("POST", "/auth/otp", { body: { phone } });
    expect((await call("POST", "/auth/otp", { body: { phone } })).status).toBe(429);
    for (let i = 0; i < 5; i++) expect((await call("POST", "/auth/verify", { body: { phone, code: "000000" } })).body.error).toBe("otp_wrong");
    expect((await call("POST", "/auth/verify", { body: { phone, code: "123456" } })).status).toBe(429);
    expect((await call("POST", "/auth/verify", { body: { phone, code: "123456" } })).body.error).toBe("otp_expired");
  });
  it("gives one session when the same code arrives many times at once", async () => {
    const phone = "+97455990002";
    await call("POST", "/auth/otp", { body: { phone } });
    const all = await Promise.all(Array.from({ length: 4 }, () => call("POST", "/auth/verify", { body: { phone, code: "123456" } })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
  });
  it("changes the refresh token on every use", async () => {
    const { refresh } = await signIn();
    const next = await call<AuthTokens>("POST", "/auth/refresh", { body: { refreshToken: refresh } });
    expect(next.status).toBe(200);
    expect((await call("POST", "/auth/refresh", { body: { refreshToken: refresh } })).status).toBe(401);
    expect((await call("POST", "/auth/refresh", { body: { refreshToken: next.body.refreshToken } })).status).toBe(200);
    expect((await call("POST", "/admin/auth/refresh", { body: { refreshToken: next.body.refreshToken } })).status).toBe(401);
  });
  it("takes a WhatsApp number from another country, as picked in the app, and only from countries that are allowed", async () => {
    const cfg = (await call<AppConfig>("GET", "/config", { lang: "ar" })).body;
    expect(cfg.phoneCountries[0]).toMatchObject({ code: "QA", dial: "974", name: "قطر", flag: "🇶🇦" });
    expect(cfg.phoneCountries.find((c) => c.code === "IN")).toMatchObject({ dial: "91" });
    const otp = (phone: string, country?: string) => call<{ phone: string; error: string }>("POST", "/auth/otp", { body: { phone, country } });
    expect((await otp("98765 43210", "IN")).body.phone).toBe("+919876543210");
    expect((await otp("0501234567", "SA")).body.phone).toBe("+966501234567");
    expect((await otp("55990011", "QA")).body.phone).toBe("+97455990011");
    expect((await otp("55990011", "IN")).body.error).toBe("phone_invalid");
    const tokens = (await call<{ tokens: AuthTokens }>("POST", "/auth/verify", { body: { phone: "+919876543210", code: "123456" } })).body.tokens;
    expect((await call("GET", "/me", { token: tokens.accessToken })).body.phone).toBe("+91 98765 43210");
    await saveSetting("signin", { countries: ["QA"] });
    expect((await otp("98765 43211", "IN")).body.error).toBe("phone_country");
    expect((await otp("+91 98765 43211", "QA")).body.error).toBe("phone_country");
    expect((await call<AppConfig>("GET", "/config")).body.phoneCountries).toHaveLength(1);
    await saveSetting("signin", DEFAULTS.signin);
  });
  it("answers in Arabic when asked", async () => {
    expect((await call("GET", "/me", { lang: "ar" })).body.message).toBe("سجّل الدخول من جديد.");
  });
});

describe("buying", () => {
  it("locks the price, pays once and gives a code", async () => {
    const { token } = await signIn();
    const offerId = await addOffer(5);
    const h = await call<OrderView>("POST", "/orders", { token, body: { offerId, qty: 1 } });
    expect(h.body).toMatchObject({ unitPrice: 2400, foodTotal: 2400, fee: 200, total: 2600, status: "held", code: null });
    const q = await call<OrderView>("PATCH", `/orders/${h.body.id}`, { token, body: { qty: 3 } });
    expect(q.body.total).toBe(7400);
    expect(await stock(offerId)).toBe(2);
    const bad = await call("POST", `/orders/${h.body.id}/pay`, { token, body: { method: "naps", simulateFailure: true } });
    expect(bad.status).toBe(402);
    const [a, b] = await Promise.all([1, 2].map(() => call<OrderView>("POST", `/orders/${h.body.id}/pay`, { token, body: { method: "naps" } })));
    expect(a!.body.code).toMatch(/^\d{4}$/);
    expect(b!.body.code).toBe(a!.body.code);
    expect((await db.select().from(t.payments).where(eq(t.payments.orderId, h.body.id))).filter((p) => p.status === "paid")).toHaveLength(1);
  });
  it("never sells more than there is, however many people tap at once", async () => {
    const offerId = await addOffer(3);
    const people = await Promise.all(Array.from({ length: 10 }, () => signIn()));
    const all = await Promise.all(people.map((p) => call("POST", "/orders", { token: p.token, body: { offerId } })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(3);
    expect(all.filter((r) => r.body.error === "sold_out")).toHaveLength(7);
    expect(await stock(offerId)).toBe(0);
  });
  it("keeps one hold per person for double taps, and frees expired holds", async () => {
    const { token } = await signIn();
    const offerId = await addOffer(5);
    const r = await Promise.all([1, 2, 3].map(() => call<OrderView>("POST", "/orders", { token, body: { offerId } })));
    expect(r.every((x) => x.status === 200)).toBe(true);
    expect(await stock(offerId)).toBe(4);
    await db.update(t.orders).set({ holdExpiresAt: min(-1) }).where(eq(t.orders.offerId, offerId));
    const held = (await db.select().from(t.orders).where(eq(t.orders.offerId, offerId))).find((o) => o.status === "held")!;
    expect((await call("POST", `/orders/${held.id}/pay`, { token, body: { method: "naps" } })).body.error).toBe("hold_expired");
    await tick();
    await tick();
    expect(await stock(offerId)).toBe(5);
  });
  it("hides other people's orders and shops' own offers", async () => {
    const a = await signIn();
    const b = await signIn();
    const offerId = await addOffer(5);
    const o = await buy(a.token, offerId);
    expect((await call("GET", `/orders/${o.id}`, { token: b.token })).status).toBe(404);
    expect((await call("POST", `/orders/${o.id}/collected`, { token: b.token })).status).toBe(409);
    expect((await call("POST", "/orders", { token: ownerToken, body: { offerId } })).body.error).toBe("own_shop");
  });
});

describe("the shop", () => {
  it("checks a code or QR, hands over, and only then can it be rated", async () => {
    const { token } = await signIn();
    const o = await buy(token, await addOffer(5));
    expect((await call("POST", `/orders/${o.id}/rating`, { token, body: { stars: 5 } })).status).toBe(409);
    expect((await call("POST", "/my-shop/check", { token: ownerToken, body: { qr: `${o.qr}x` } })).body.error).toBe("code_wrong");
    expect((await call("POST", "/my-shop/check", { token: ownerToken, body: { qr: o.qr } })).body.id).toBe(o.id);
    expect((await call("POST", "/my-shop/check", { token: ownerToken, body: { code: o.code } })).body.id).toBe(o.id);
    expect((await call("POST", `/my-shop/orders/${o.id}/hand-over`, { token: ownerToken })).status).toBe(200);
    expect((await call("POST", `/my-shop/orders/${o.id}/hand-over`, { token: ownerToken })).status).toBe(409);
    expect((await call("POST", `/orders/${o.id}/rating`, { token, body: { stars: 5, tags: ["fresh"], text: "Good" } })).status).toBe(200);
    expect((await call("POST", `/orders/${o.id}/rating`, { token, body: { stars: 1 } })).body.error).toBe("already_rated");
  });
  it("lets staff check codes but not post offers or see earnings", async () => {
    await call("POST", "/my-shop/staff", { token: ownerToken, body: { phone: "+97455770001", name: "Bilal" } });
    const staff = await signIn("+97455770001");
    expect((await call("GET", "/my-shop/orders", { token: staff.token })).status).toBe(200);
    expect((await call("GET", "/my-shop/earnings", { token: staff.token })).status).toBe(403);
    expect((await call("GET", "/my-shop/today", { token: staff.token })).status).toBe(403);
    expect((await call("GET", "/my-shop/today", { token: (await signIn()).token })).status).toBe(404);
  });
  it("refuses prices and times that do not make sense", async () => {
    const base = { title: "Box", contents: "Food in a box", icon: "bread", category: "bakery", veg: true, allergens: [], qty: 5, usualPrice: 4800, madeAt: "14:00", eatBefore: "23:59", start: "23:58", pickupEnd: "23:59", firstPrice: 3200, lastPrice: 2000 };
    expect((await call("POST", "/my-shop/offers", { token: ownerToken, body: { ...base, lastPrice: 4000 } })).body.error).toBe("price_order");
    expect((await call("POST", "/my-shop/offers", { token: ownerToken, body: base })).body.error).toBe("time_order");
  });
  it("suggests times that can be posted as they are, at any hour", async () => {
    const [shop] = await db.select().from(t.shops).where(eq(t.shops.id, shopId));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (const hour of ["00:30", "14:00", "19:02", "21:47", "23:58"]) {
        vi.setSystemTime(new Date(`2027-01-10T${hour}:20+03:00`));
        const times = await offerTimes();
        // The person takes three minutes to fill in the rest.
        vi.setSystemTime(Date.now() + 100_000);
        const id = await postOffer(shop!, { title: "Late box", contents: "Food in a box", icon: "bread", category: "bakery", veg: true, allergens: [], qty: 5, usualPrice: 4800, firstPrice: 3200, lastPrice: 2000, ...times });
        const [o] = await db.delete(t.offers).where(eq(t.offers.id, id)).returning();
        expect([hour, o!.startsAt.getTime() >= Date.now(), o!.madeAt < o!.startsAt, o!.pickupEnd < o!.eatBefore]).toEqual([hour, true, true, true]);
      }
    } finally { vi.useRealTimers(); }
  });
  it("counts boxes sold over the counter", async () => {
    const id = await addOffer(1);
    expect((await call("PATCH", `/my-shop/offers/${id}`, { token: ownerToken, body: { stock: -1 } })).body).toMatchObject({ left: 0, state: "sold_out", sold: 0 });
    expect((await call("PATCH", `/my-shop/offers/${id}`, { token: ownerToken, body: { stock: -1 } })).status).toBe(409);
  });
});

describe("complaints, refunds and payouts", () => {
  it("pauses sales for bad food, refunds once, and takes a late refund off the next payout", async () => {
    const { token } = await signIn();
    const offerId = await addOffer(9);
    const o = await buy(token, offerId);
    const later = await buy(token, offerId, 2);
    expect((await call("POST", `/orders/${o.id}/complaint`, { token, body: { reason: "bad_food", text: "Smelled sour" } })).status).toBe(200);
    expect((await db.select().from(t.offers).where(eq(t.offers.id, offerId)))[0]!.status).toBe("paused");

    // Close today, with the complaint open: that payout must not go out.
    const today = dayKey(new Date(), "Asia/Qatar");
    await closeDay(today);
    await closeDay(today);
    const due = (await call<PayoutRow[]>("GET", "/admin/payouts?scope=due", { token: superToken })).body;
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ status: "open_complaint" });
    expect((await call("POST", "/admin/payouts/sent", { token: superToken, body: { ids: [due[0]!.id] } })).status).toBe(409);

    const [c] = (await call<AdminComplaint[]>("GET", "/admin/complaints", { token: superToken })).body;
    expect(c).toMatchObject({ foodSafety: true, shopPaused: true, total: 2600 });
    const twice = await Promise.all([1, 2].map(() => call("POST", `/admin/complaints/${c!.id}/resolve`, { token: superToken, body: { action: "refund" } })));
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    const after = (await call<PayoutRow[]>("GET", "/admin/payouts?scope=due", { token: superToken })).body[0]!;
    expect(after.net).toBe(due[0]!.net - 2040);
    expect(after.status).toBe("ready");
    expect((await call("POST", "/admin/payouts/sent", { token: superToken, body: { ids: [after.id] } })).body.sent).toBe(1);

    expect((await call("POST", `/admin/orders/${later.id}/refund`, { token: superToken, body: { note: "Agreed by phone" } })).status).toBe(200);
    expect((await db.select().from(t.payoutAdjustments))[0]!.amount).toBe(-4080);
    expect((await call<OrderView>("GET", `/orders/${later.id}`, { token })).body.status).toBe("refunded");
  });
});

describe("admin access", () => {
  it("keeps people to their permissions, and settings to the super admin", async () => {
    const staff = await adminToken("staff@example.com", "super-password-1");
    expect((await call("GET", "/admin/orders", { token: staff })).status).toBe(200);
    for (const u of ["shops", "payouts", "complaints", "customers", "settings", "settings/otp", "admins", "audit", "areas"]) expect((await call("GET", `/admin/${u}`, { token: staff })).status).toBe(403);
    expect((await call("GET", "/admin/today", { token: ownerToken })).status).toBe(401);
    expect((await call("GET", "/me", { token: superToken })).status).toBe(401);
  });
  it("will not remove the last super admin, and signs out people who are turned off", async () => {
    const [me] = await db.select().from(t.admins).where(eq(t.admins.email, "super@example.com"));
    expect((await call("PATCH", `/admin/admins/${me!.id}`, { token: superToken, body: { active: false } })).body.error).toBe("last_super");
    const token = await adminToken("staff@example.com", "super-password-1");
    const [staff] = await db.select().from(t.admins).where(eq(t.admins.email, "staff@example.com"));
    await call("PATCH", `/admin/admins/${staff!.id}`, { token: superToken, body: { active: false } });
    expect((await call("GET", "/admin/orders", { token })).status).toBe(401);
  });
});

describe("busy times", () => {
  it("answers 429 with Retry-After when one person sends too much", async () => {
    const { token } = await signIn();
    const all = await Promise.all(Array.from({ length: 90 }, () => call("GET", "/areas", { token })));
    const limited = all.filter((r) => r.status === 429);
    expect(limited.length).toBeGreaterThan(20);
    expect(Number(limited[0]!.headers["retry-after"])).toBeGreaterThan(0);
    expect((await call("GET", "/areas", { token: (await signIn()).token })).status).toBe(200);
  });
});

describe("WhatsApp codes", () => {
  let server: Server;
  let base = "";
  let status = 200;
  let answer = '{"success":true}';
  const seen: { url: string; headers: IncomingMessage["headers"]; body: string }[] = [];
  let stop: () => Promise<void>;
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d)).on("end", () => {
        seen.push({ url: req.url!, headers: req.headers, body });
        res.writeHead(status, { "content-type": "application/json" }).end(answer);
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    stop = await startWorkers({ otp: (j) => sendOtp(j.phone, j.otp, j.lang), tick: async () => {} });
  });
  afterAll(async () => {
    await stop();
    server.close();
    await saveSetting("otp", DEFAULTS.otp);
  });
  const form = () => ({ enabled: true, testMode: false, baseUrl: base, path: "/api/send?x=1", method: "POST", auth: "bearer", authName: "", body: '{"to":"{{phone}}","code":"{{otp}}","text":"{{message}}"}', contentType: "json", phoneFormat: "digits", successField: "success", successValue: "true", messageEn: 'Your "{{app}}" code: {{otp}}', messageAr: "{{otp}} رمز {{app}}", apiKey: "k-12345678-abcd" });

  it("saves the connection without ever giving the key back", async () => {
    const r = await call("PUT", "/admin/settings/otp", { token: superToken, body: form() });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ apiKeySet: true, apiKeyHint: "••••abcd" });
    expect(r.text).not.toContain("k-12345678");
    expect(JSON.stringify(await db.select().from(t.settings))).not.toContain("k-12345678");
    expect((await call("PUT", "/admin/settings/otp", { token: superToken, body: { ...form(), body: "not json" } })).status).toBe(400);
  });
  it("sends a real code that signs the person in", async () => {
    const phone = "+97455880001";
    const r = await call("POST", "/auth/otp", { body: { phone }, lang: "ar" });
    expect(r.body).toMatchObject({ testCode: null });
    const sent = seen.at(-1)!;
    expect(sent.url).toBe("/api/send?x=1");
    expect(sent.headers.authorization).toBe("Bearer k-12345678-abcd");
    const b = JSON.parse(sent.body) as { to: string; code: string; text: string };
    expect(b).toMatchObject({ to: "97455880001", text: `${b.code} رمز درج` });
    expect((await call("POST", "/auth/verify", { body: { phone, code: "123456" === b.code ? "000000" : "123456" } })).status).toBe(400);
    expect((await call("POST", "/auth/verify", { body: { phone, code: b.code } })).status).toBe(200);
  });
  it("tells the person when the provider fails, and lets them try again at once", async () => {
    const phone = "+97455880002";
    status = 500;
    expect((await call("POST", "/auth/otp", { body: { phone } })).body.error).toBe("otp_send_failed");
    status = 200;
    answer = '{"success":false,"reason":"no credit"}';
    expect((await call("POST", "/auth/otp", { body: { phone } })).body.error).toBe("otp_send_failed");
    answer = '{"success":true}';
    expect((await call("POST", "/auth/otp", { body: { phone } })).status).toBe(200);
    const log = await call("GET", "/admin/settings/otp/log", { token: superToken });
    expect(log.text).toContain("no credit");
    expect(log.text).not.toContain("+97455880002");
  });
});
