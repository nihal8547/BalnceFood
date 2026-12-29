import { ALLERGENS, CATEGORIES, COMPLAINT_REASONS, FOOD_ICONS, RATING_TAGS, SHOP_KINDS, type AppConfig } from "@daraj/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { fail } from "../lib/errors";
import { limitOrThrow } from "../lib/rateLimit";
import { getSetting } from "../lib/settings";
import * as auth from "../services/auth";
import * as files from "../services/files";
import { listNotifications } from "../services/notify";
import * as offers from "../services/offers";
import * as orders from "../services/orders";
import { testPayments } from "../services/payments";
import { addDevice, removeDevice } from "../services/push";
import * as shop from "../services/shop";
import * as users from "../services/users";
import { flag, hhmm, idOf, line, list, parse, userOf } from "./helpers";
import { phoneCountries, phoneCountryCodes, phoneOf } from "../lib/phone";

/** Which country a typed number is from, as picked in the app. */
const country2 = z.string().regex(/^[A-Z]{2}$/).optional();
const code6 = z.string().regex(/^\d{6}$/);
const price = z.number().int().min(100).max(10_000_000);

export async function appRoutes(app: FastifyInstance) {
  app.get("/config", async (req): Promise<AppConfig> => {
    const [g, market, testOtp, codes] = await Promise.all([getSetting("general"), getSetting("market"), auth.otpTestMode(), phoneCountryCodes()]);
    const ar = req.lang === "ar";
    return { appName: ar ? g.appNameAr : g.appNameEn, maintenance: g.maintenance, supportPhone: g.supportPhone, supportWhatsapp: g.supportWhatsapp, market, phoneCountries: phoneCountries(codes, req.lang), terms: ar ? g.termsAr : g.termsEn, privacy: ar ? g.privacyAr : g.privacyEn, mapTiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", mapAttribution: "© OpenStreetMap contributors", testPayments: testPayments(), testOtp };
  });

  /* sign in */
  app.post("/auth/otp", (req) => {
    const b = parse(z.object({ phone: z.string().min(4).max(24), country: country2 }), req.body);
    return auth.requestOtp(b.phone, req.ip, req.lang, b.country);
  });
  app.post("/auth/verify", async (req) => {
    const b = parse(z.object({ phone: z.string().min(6).max(24), code: code6 }), req.body);
    return auth.verifyOtp(b.phone, b.code, req.ip, req.lang);
  });
  app.post("/auth/refresh", (req) => auth.refresh(parse(z.object({ refreshToken: z.string().min(20).max(200) }), req.body).refreshToken, "app"));
  app.post("/auth/logout", async (req) => {
    await auth.closeSession(parse(z.object({ refreshToken: z.string().min(20).max(200) }), req.body).refreshToken);
    return { ok: true };
  });

  /* account */
  app.get("/me", async (req) => users.me(await userOf(req), req.lang));
  app.patch("/me", async (req) => {
    const b = parse(z.object({
      name: line(1, 60).optional(), lang: z.enum(["en", "ar"]).optional(), areaId: z.uuid().optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), radiusM: z.number().int().min(500).max(10_000).optional(),
      alerts: z.object({ priceReached: z.boolean(), savedShops: z.boolean(), pickupEnding: z.boolean(), nearby: z.boolean(), promos: z.boolean(), quietNight: z.boolean() }).partial().optional(),
    }), req.body);
    return users.me(await users.updateMe(await userOf(req), b), b.lang ?? req.lang);
  });
  /* push messages: the phone says where it can be reached */
  app.put("/me/device", async (req) => {
    const u = await userOf(req);
    await limitOrThrow(`device:${u.id}`, { limit: 30, windowSec: 3600 });
    const b = parse(z.discriminatedUnion("platform", [z.object({ platform: z.literal("android"), token: z.string().regex(/^[\w:.-]{60,1000}$/) }), z.object({ platform: z.literal("ios"), token: z.string().regex(/^[0-9a-fA-F]{64,200}$/) })]), req.body);
    await addDevice(u.id, req.who!.sid, b.platform, b.token);
    return { ok: true };
  });
  app.delete("/me/device", async (req) => {
    await userOf(req);
    await removeDevice(req.who!.sid);
    return { ok: true };
  });
  app.get("/areas", (req) => offers.areas(req.lang, parse(z.object({ q: z.string().max(60).default("") }), req.query).q));
  app.get("/notifications", async (req) => listNotifications((await userOf(req)).id, req.lang));

  /* finding food */
  app.get("/home", async (req) => offers.home(await userOf(req), req.lang));
  app.get("/offers", async (req) => {
    const f = parse(z.object({
      q: z.string().max(60).optional(), veg: flag.optional(), categories: list(CATEGORIES).optional(), avoid: list(ALLERGENS).optional(), minPrice: z.coerce.number().int().min(0).optional(), maxPrice: z.coerce.number().int().min(0).optional(),
      pickupBefore: hhmm.optional(), pickupAfter: hhmm.optional(), sort: z.enum(["near", "price", "drop"]).default("near"), radiusM: z.coerce.number().int().min(500).max(10_000).optional(),
    }), req.query);
    return offers.search(await userOf(req), f, req.lang);
  });
  app.get("/offers/:id", async (req) => offers.offerDetail(await userOf(req), idOf(req), req.lang));
  app.get("/offers/:id/similar", async (req) => offers.similar(await userOf(req), idOf(req), req.lang));
  app.put("/offers/:id/alert", async (req) => {
    await offers.setAlert(await userOf(req), idOf(req), parse(z.object({ kind: z.enum(["price", "last_one"]) }), req.body).kind);
    return { ok: true };
  });
  app.put("/start-alert", async (req) => {
    await users.setStartAlert(await userOf(req), parse(z.object({ on: z.boolean() }), req.body).on);
    return { ok: true };
  });
  app.get("/shops/:id", async (req) => offers.shopPage(await userOf(req), idOf(req), req.lang));
  app.put("/shops/:id/saved", async (req) => {
    await users.saveShop(await userOf(req), idOf(req), parse(z.object({ on: z.boolean() }), req.body).on);
    return { ok: true };
  });
  app.get("/saved-shops", async (req) => users.savedShops(await userOf(req), req.lang));

  /* orders */
  const qty = z.number().int().min(1).max(10);
  app.get("/orders", async (req) => orders.listOrders(await userOf(req), req.lang));
  app.get("/orders/:id", async (req) => orders.orderView(await userOf(req), idOf(req), req.lang));
  app.post("/orders", async (req) => {
    const u = await userOf(req);
    // Holding food takes it off sale, so nobody may do it over and over.
    await limitOrThrow(`hold:${u.id}`, { limit: 20, windowSec: 600 });
    const b = parse(z.object({ offerId: z.uuid(), qty: qty.default(1) }), req.body);
    return orders.hold(u, b.offerId, b.qty, req.lang);
  });
  app.patch("/orders/:id", async (req) => orders.changeQty(await userOf(req), idOf(req), parse(z.object({ qty }), req.body).qty, req.lang));
  app.post("/orders/:id/cancel", async (req) => {
    await orders.cancelHold(await userOf(req), idOf(req));
    return { ok: true };
  });
  app.post("/orders/:id/pay", async (req) => {
    const u = await userOf(req);
    await limitOrThrow(`pay:${u.id}`, { limit: 15, windowSec: 600 });
    const b = parse(z.object({ method: z.enum(["apple_pay", "mada", "naps", "benefit", "upi", "card"]), simulateFailure: z.boolean().default(false) }), req.body);
    return orders.pay(u, idOf(req), b.method, b.simulateFailure, req.lang);
  });
  app.post("/orders/:id/collected", async (req) => {
    const u = await userOf(req);
    await orders.markPickedUp({ orderId: idOf(req), userId: u.id });
    return orders.orderView(u, idOf(req), req.lang);
  });
  app.post("/orders/:id/rating", async (req) => {
    const b = parse(z.object({ stars: z.number().int().min(1).max(5), tags: z.array(z.enum(RATING_TAGS)).max(4).default([]), text: line(0, 500).default("") }), req.body);
    await orders.rate(await userOf(req), idOf(req), b.stars, [...new Set(b.tags)], b.text);
    return { ok: true };
  });
  app.post("/orders/:id/complaint", async (req) => {
    const b = parse(z.object({ reason: z.enum(COMPLAINT_REASONS), text: line(0, 1000).default(""), photoId: z.uuid().nullable().default(null) }), req.body);
    await orders.complain(await userOf(req), idOf(req), b.reason, b.text, b.photoId);
    return { ok: true };
  });

  /* photos */
  app.post("/files", async (req) => {
    const u = await userOf(req);
    await limitOrThrow(`files:${u.id}`, { limit: 20, windowSec: 3600 });
    const { kind } = parse(z.object({ kind: z.enum(["shop", "complaint"]) }), req.query);
    const f = await req.file();
    if (!f) return fail(400, "file_type");
    return { id: await files.saveFile(await f.toBuffer(), kind, u.id) };
  });
  // Shop fronts are public. Complaint photos are only served through the admin routes.
  app.get("/files/:id", async (req, reply) => {
    const f = await files.getFile(idOf(req));
    if (f.kind !== "shop") return fail(404, "not_found");
    return reply.type(f.mime).header("cache-control", "public, max-age=86400, immutable").send(files.streamFile(f.id));
  });

  /* the shop side */
  app.post("/my-shop", async (req) => {
    const u = await userOf(req);
    const b = parse(z.object({
      name: line(2, 60), kind: z.enum(SHOP_KINDS), crNumber: line(4, 30), licenceNumber: line(4, 30), iban: line(15, 42), areaId: z.uuid(), address: line(3, 160),
      lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), photoId: z.uuid().nullable().optional(), phone: z.string().max(24).optional(),
    }), req.body);
    await shop.register(u, { ...b, phone: b.phone ? await phoneOf(b.phone) : undefined });
    return shop.shopProfile(await shop.myShop(u, "owner"), req.lang);
  });
  app.get("/my-shop", async (req) => shop.shopProfile(await shop.myShop(await userOf(req), "staff"), req.lang));
  app.patch("/my-shop", async (req) => {
    const u = await userOf(req);
    const b = parse(z.object({ isOpen: z.boolean(), openTime: hhmm, closeTime: hhmm, remindDaily: z.boolean(), address: line(3, 160), iban: line(15, 42) }).partial(), req.body);
    await shop.updateShop(await shop.myShop(u, "owner"), b);
    return shop.shopProfile(await shop.myShop(u, "owner"), req.lang);
  });
  app.post("/my-shop/staff", async (req) => {
    const u = await userOf(req);
    const b = parse(z.object({ phone: z.string().min(4).max(24), country: country2, name: line(1, 60) }), req.body);
    await shop.addStaff(await shop.myShop(u, "owner", true), b.phone, b.name, b.country);
    return shop.shopProfile(await shop.myShop(u, "owner"), req.lang);
  });
  app.delete("/my-shop/staff/:id", async (req) => {
    const s = await shop.myShop(await userOf(req), "owner");
    await shop.removeStaff(s, idOf(req));
    return shop.shopProfile(s, req.lang);
  });
  const owner = async (req: Parameters<typeof userOf>[0]) => shop.myShop(await userOf(req), "owner", true);
  const staff = async (req: Parameters<typeof userOf>[0]) => shop.myShop(await userOf(req), "staff", true);
  app.get("/my-shop/today", async (req) => shop.today(await owner(req), req.lang));
  app.get("/my-shop/items", async (req) => shop.items(await owner(req), req.lang));
  app.get("/my-shop/times", async (req) => (await owner(req), shop.offerTimes()));
  app.post("/my-shop/preview", async (req) => {
    const b = parse(z.object({ firstPrice: price, lastPrice: price, start: hhmm }), req.body);
    return shop.preview(await owner(req), b.firstPrice, b.lastPrice, b.start, req.lang);
  });
  app.post("/my-shop/offers", async (req) => {
    const s = await owner(req);
    await limitOrThrow(`offer:${s.id}`, { limit: 20, windowSec: 3600 });
    const b = parse(z.object({
      itemId: z.uuid().nullable().optional(), title: line(2, 60), contents: line(3, 300), icon: z.enum(FOOD_ICONS), category: z.enum(CATEGORIES), veg: z.boolean(), allergens: z.array(z.enum(ALLERGENS)).max(4),
      qty: z.number().int().min(1).max(200), usualPrice: price, madeAt: hhmm, eatBefore: hhmm, start: hhmm, pickupEnd: hhmm, firstPrice: price, lastPrice: price,
    }), req.body);
    return { id: await shop.postOffer(s, b) };
  });
  app.post("/my-shop/offers/repeat", async (req) => ({ id: await shop.repeatOffer(await owner(req)) }));
  app.get("/my-shop/offers/:id", async (req) => shop.shopOffer(await owner(req), idOf(req), req.lang));
  app.patch("/my-shop/offers/:id", async (req) => {
    const b = parse(z.object({ stock: z.union([z.literal(1), z.literal(-1)]), hold: z.boolean(), end: z.literal(true) }).partial(), req.body);
    return shop.changeOffer(await owner(req), idOf(req), b, req.lang);
  });
  app.get("/my-shop/orders", async (req) => shop.shopOrders(await staff(req), req.lang));
  app.post("/my-shop/check", async (req) => {
    const s = await staff(req);
    await limitOrThrow(`check:${s.id}`, { limit: 60, windowSec: 60 });
    return shop.checkCode(s, parse(z.object({ code: z.string().regex(/^\d{4}$/), qr: z.string().max(200) }).partial().refine((x) => x.code || x.qr), req.body), req.lang);
  });
  app.post("/my-shop/orders/:id/hand-over", async (req) => {
    await shop.handOver(await staff(req), idOf(req));
    return { ok: true };
  });
  app.get("/my-shop/earnings", async (req) => shop.earnings(await owner(req), req.lang));
  app.get("/my-shop/statement", async (req) => ({ csv: await shop.statement(await owner(req), req.lang) }));
}
