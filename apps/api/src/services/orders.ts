import type { ComplaintReason, Lang, OrderView, PayMethod, RatingTag } from "@daraj/shared";
import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, t, type Db, type Tx } from "../db";
import { digits, hmac, same } from "../lib/crypto";
import { AppError, fail } from "../lib/errors";
import { commissionOf, stateOf, stepAt } from "../lib/pricing";
import { getSetting } from "../lib/settings";
import { clockLong, kmLabel, metres, shortDate } from "../lib/time";
import { notify } from "./notify";
import { by, ctx, getOffer, offersChanged, pointOf, type AreaRow, type Ctx, type OfferRow, type Point, type ShopRow, type UserRow } from "./offers";
import { paymentProvider } from "./payments";

export type OrderRow = typeof t.orders.$inferSelect;
type Full = { order: OrderRow; offer: OfferRow; shop: ShopRow; area: AreaRow; rated: string | null; complained: string | null };

const COMPLAIN_HOURS = 48;
const MAX_HOLDS = 3;
const MAX_QTY = 10;

const full = () =>
  db.select({ order: t.orders, offer: t.offers, shop: t.shops, area: t.areas, rated: t.reviews.id, complained: t.complaints.id }).from(t.orders)
    .innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).innerJoin(t.shops, eq(t.shops.id, t.orders.shopId)).innerJoin(t.areas, eq(t.areas.id, t.shops.areaId))
    .leftJoin(t.reviews, eq(t.reviews.orderId, t.orders.id)).leftJoin(t.complaints, eq(t.complaints.orderId, t.orders.id));

/** The QR holds the order and a signature, so a guessed or edited code does not scan. */
export const qrFor = (o: OrderRow) => `daraj:${o.id}:${hmac("qr", o.id, o.code ?? "").slice(0, 20)}`;
export const readQr = (text: string) => {
  const [tag, id, sig] = text.split(":");
  return tag === "daraj" && id && sig ? { id, valid: (o: OrderRow) => same(sig, hmac("qr", o.id, o.code ?? "").slice(0, 20)) } : null;
};

function view(r: Full, c: Ctx, from: Point): OrderView {
  const { order: o, offer, shop: s, area } = r;
  const tz = c.market.timezone;
  const d = from ? metres(from, s) : null;
  const secs = (x: Date) => Math.max(0, Math.round((x.getTime() - c.now.getTime()) / 1000));
  const paid = o.status === "paid";
  const complaintOpen = o.paidAt !== null && c.now.getTime() - (o.pickedUpAt ?? offer.pickupEnd).getTime() < COMPLAIN_HOURS * 3_600_000;
  return {
    id: o.id, status: o.status, code: paid ? o.code : null, qr: paid ? qrFor(o) : null,
    offer: { id: offer.id, title: by(offer, "title", c.lang), icon: offer.icon },
    shop: { id: s.id, name: by(s, "name", c.lang), area: by(area, "name", c.lang), address: by(s, "address", c.lang), phone: s.phone, lat: s.lat, lng: s.lng },
    qty: o.qty, maxQty: o.status === "held" ? Math.min(MAX_QTY, o.qty + offer.qtyLeft) : o.qty, unitPrice: o.unitPrice, usualTotal: offer.usualPrice * o.qty,
    foodTotal: o.foodTotal, fee: o.fee, total: o.total, holdSecondsLeft: o.status === "held" ? secs(o.holdExpiresAt) : 0,
    pickupEndLabel: clockLong(offer.pickupEnd, tz, c.lang), pickupSecondsLeft: secs(offer.pickupEnd),
    distanceLabel: d === null ? null : kmLabel(d, c.lang), walkMinutes: d === null ? null : Math.max(1, Math.round(d / 75)),
    dateLabel: shortDate(o.paidAt ?? o.createdAt, tz, c.lang), payMethods: c.market.payMethods,
    canRate: o.status === "picked_up" && !r.rated, canComplain: ["paid", "picked_up", "no_show"].includes(o.status) && !r.complained && complaintOpen,
  };
}

async function mine(userId: string, id: string): Promise<Full> {
  const [r] = await full().where(and(eq(t.orders.id, id), eq(t.orders.userId, userId)));
  return r ?? fail(404, "not_found");
}
export async function orderView(user: UserRow, id: string, lang: Lang) {
  return view(await mine(user.id, id), await ctx(lang), (await pointOf(user)).point);
}
export async function listOrders(user: UserRow, lang: Lang) {
  const c = await ctx(lang);
  const { point } = await pointOf(user);
  const rows = await full().where(and(eq(t.orders.userId, user.id), inArray(t.orders.status, ["paid", "picked_up", "refunded", "no_show"]))).orderBy(desc(t.orders.createdAt)).limit(100);
  const all = rows.map((r) => view(r, c, point));
  return { active: all.filter((o) => o.status === "paid"), past: all.filter((o) => o.status !== "paid") };
}

/** Puts food back on sale. Safe to call twice: only one caller can move the order out of `held`. */
async function release(tx: Db | Tx, orderId: string, to: "expired" | "cancelled") {
  const [o] = await tx.update(t.orders).set({ status: to }).where(and(eq(t.orders.id, orderId), eq(t.orders.status, "held"))).returning();
  if (o) await tx.update(t.offers).set({ qtyLeft: sql`least(${t.offers.qtyTotal}, ${t.offers.qtyLeft} + ${o.qty})`, soldOutAt: null }).where(eq(t.offers.id, o.offerId));
  return !!o;
}

/** Takes boxes out of stock in a single statement, so two buyers can never get the last one. */
async function takeStock(tx: Tx, offerId: string, n: number) {
  const [o] = await tx.update(t.offers).set({ qtyLeft: sql`${t.offers.qtyLeft} - ${n}`, soldOutAt: sql`case when ${t.offers.qtyLeft} - ${n} = 0 then now() else null end` })
    .where(and(eq(t.offers.id, offerId), gte(t.offers.qtyLeft, n), eq(t.offers.status, "live"))).returning();
  if (o) return o;
  const [now] = await tx.select({ left: t.offers.qtyLeft }).from(t.offers).where(eq(t.offers.id, offerId));
  return fail(409, now?.left ? "not_enough" : "sold_out");
}

/** Locks today's price for a few minutes and keeps the food aside while the person pays. */
export async function hold(user: UserRow, offerId: string, qty: number, lang: Lang) {
  const c = await ctx(lang);
  const { offer, shop } = await getOffer(offerId);
  if (shop.ownerId === user.id) return fail(409, "own_shop");
  const id = await db.transaction(async (tx) => {
    // One at a time per person, so double taps cannot make two holds.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${user.id}, 1))`);
    const held = await tx.select().from(t.orders).where(and(eq(t.orders.userId, user.id), eq(t.orders.status, "held")));
    for (const h of held) if (h.offerId === offerId || h.holdExpiresAt <= c.now) await release(tx, h.id, h.offerId === offerId ? "cancelled" : "expired");
    if (held.filter((h) => h.offerId !== offerId && h.holdExpiresAt > c.now).length >= MAX_HOLDS) return fail(409, "too_many_holds");
    // Check after the lock, against fresh stock.
    const [fresh] = await tx.select().from(t.offers).where(eq(t.offers.id, offerId));
    const state = stateOf(fresh!, c.now, c.pricing.lastBuyMinutes);
    if (state === "sold_out") return fail(409, "sold_out");
    if (state !== "live" || shop.status !== "approved" || !shop.isOpen) return fail(409, "offer_closed");
    const row = await takeStock(tx, offerId, qty);
    const step = stepAt(row, c.now);
    const unitPrice = row.prices[step]!;
    const foodTotal = unitPrice * qty;
    const commissionPct = shop.commissionPct ?? c.pricing.commissionPct;
    const [o] = await tx.insert(t.orders).values({
      offerId, shopId: offer.shopId, userId: user.id, qty, unitPrice, step, foodTotal, fee: c.pricing.platformFee, total: foodTotal + c.pricing.platformFee,
      commission: commissionOf(foodTotal, commissionPct), commissionPct, holdExpiresAt: new Date(c.now.getTime() + c.pricing.holdMinutes * 60_000),
    }).returning({ id: t.orders.id });
    return o!.id;
  });
  await offersChanged();
  return orderView(user, id, lang);
}

export async function changeQty(user: UserRow, id: string, qty: number, lang: Lang) {
  await db.transaction(async (tx) => {
    const [o] = await tx.select().from(t.orders).where(and(eq(t.orders.id, id), eq(t.orders.userId, user.id))).for("update");
    if (!o) return fail(404, "not_found");
    if (o.status !== "held" || o.holdExpiresAt <= new Date()) return fail(409, "hold_expired");
    if (qty > o.qty) await takeStock(tx, o.offerId, qty - o.qty);
    else if (qty < o.qty) await tx.update(t.offers).set({ qtyLeft: sql`least(${t.offers.qtyTotal}, ${t.offers.qtyLeft} + ${o.qty - qty})`, soldOutAt: null }).where(eq(t.offers.id, o.offerId));
    const foodTotal = o.unitPrice * qty;
    await tx.update(t.orders).set({ qty, foodTotal, total: foodTotal + o.fee, commission: commissionOf(foodTotal, o.commissionPct) }).where(eq(t.orders.id, id));
  });
  await offersChanged();
  return orderView(user, id, lang);
}

export async function cancelHold(user: UserRow, id: string) {
  await mine(user.id, id);
  await db.transaction((tx) => release(tx, id, "cancelled"));
  await offersChanged();
}

export async function pay(user: UserRow, id: string, method: PayMethod, simulateFailure: boolean, lang: Lang) {
  const provider = paymentProvider();
  if (!provider) return fail(503, "payment_unavailable");
  const market = await getSetting("market");
  if (!market.payMethods.includes(method)) return fail(400, "pay_method");

  const paid = await db.transaction(async (tx) => {
    // The row stays locked until the charge is settled, so a second tap waits here and then sees "paid".
    const [o] = await tx.select().from(t.orders).where(and(eq(t.orders.id, id), eq(t.orders.userId, user.id))).for("update");
    if (!o) return fail(404, "not_found");
    if (o.status === "paid") return true;
    if (o.status !== "held" || o.holdExpiresAt <= new Date()) return fail(409, "hold_expired");
    const [p] = await tx.insert(t.payments).values({ orderId: id, provider: provider.name, method, amount: o.total, currency: market.currency }).returning();
    const r = await provider.charge({ orderId: id, paymentId: p!.id, amount: o.total, currency: market.currency, method, simulateFailure });
    if (!r.ok) {
      await tx.update(t.payments).set({ status: "failed", failure: r.reason, updatedAt: new Date() }).where(eq(t.payments.id, p!.id));
      return false;
    }
    await tx.update(t.payments).set({ status: "paid", providerRef: r.ref, updatedAt: new Date() }).where(eq(t.payments.id, p!.id));
    // Four digits, unique among the orders this shop is still waiting for.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${o.shopId}, 2))`);
    const used = new Set((await tx.select({ code: t.orders.code }).from(t.orders).where(and(eq(t.orders.shopId, o.shopId), eq(t.orders.status, "paid")))).map((x) => x.code));
    let code = digits(4);
    while (used.has(code)) code = digits(4);
    await tx.update(t.orders).set({ status: "paid", code, payMethod: method, paidAt: new Date() }).where(eq(t.orders.id, id));
    const [offer] = await tx.select().from(t.offers).where(eq(t.offers.id, o.offerId));
    const [shop] = await tx.select().from(t.shops).where(eq(t.shops.id, o.shopId));
    await notify(tx, [shop!.ownerId], "shop_order", { titleEn: offer!.titleEn, titleAr: offer!.titleAr, qty: o.qty, code }, "/shop/orders");
    return true;
  });
  const order = await orderView(user, id, lang);
  if (!paid) throw new AppError(402, "payment_failed", { details: { order } });
  return order;
}

/** Marks food as collected, whether the shop checked the code or the buyer pressed the button. */
export async function markPickedUp(where: { orderId: string; userId?: string; shopId?: string }) {
  return db.transaction(async (tx) => {
    const [o] = await tx.update(t.orders).set({ status: "picked_up", pickedUpAt: new Date() })
      .where(and(eq(t.orders.id, where.orderId), eq(t.orders.status, "paid"), where.userId ? eq(t.orders.userId, where.userId) : undefined, where.shopId ? eq(t.orders.shopId, where.shopId) : undefined)).returning();
    if (!o) return fail(409, "wrong_status");
    const [offer] = await tx.select().from(t.offers).where(eq(t.offers.id, o.offerId));
    await notify(tx, [o.userId], "rate", { titleEn: offer!.titleEn, titleAr: offer!.titleAr }, `/order/${o.id}/rate`);
    return o;
  });
}

export async function rate(user: UserRow, id: string, stars: number, tags: RatingTag[], text: string) {
  const { order } = await mine(user.id, id);
  if (order.status !== "picked_up") return fail(409, "wrong_status");
  const done = await db.insert(t.reviews).values({ orderId: id, shopId: order.shopId, userId: user.id, stars, tags, text }).onConflictDoNothing().returning();
  if (!done.length) return fail(409, "already_rated");
}

export async function complain(user: UserRow, id: string, reason: ComplaintReason, text: string, photoId: string | null) {
  const c = await ctx(user.lang);
  const r = await mine(user.id, id);
  if (r.complained) return fail(409, "already_reported");
  if (!["paid", "picked_up", "no_show"].includes(r.order.status)) return fail(409, "wrong_status");
  if (!view(r, c, null).canComplain) return fail(409, "complaint_late");
  if (photoId) {
    const [f] = await db.select().from(t.files).where(and(eq(t.files.id, photoId), eq(t.files.userId, user.id), eq(t.files.kind, "complaint")));
    if (!f) return fail(400, "bad_request");
  }
  await db.transaction(async (tx) => {
    const done = await tx.insert(t.complaints).values({ orderId: id, shopId: r.order.shopId, userId: user.id, reason, text, photoId }).onConflictDoNothing().returning();
    if (!done.length) return fail(409, "already_reported");
    // Food safety first: stop this shop's sales until someone has looked.
    if (reason === "bad_food") await tx.update(t.offers).set({ status: "paused" }).where(and(eq(t.offers.shopId, r.order.shopId), eq(t.offers.status, "live")));
  });
  await offersChanged();
}

/** Gives the money back. Called only from the admin side. */
export async function refund(tx: Tx, orderId: string) {
  const [o] = await tx.select().from(t.orders).where(eq(t.orders.id, orderId)).for("update");
  if (!o || !["paid", "picked_up", "no_show"].includes(o.status)) return fail(409, "wrong_status");
  const provider = paymentProvider();
  if (!provider) return fail(503, "payment_unavailable");
  const [p] = await tx.select().from(t.payments).where(and(eq(t.payments.orderId, orderId), eq(t.payments.status, "paid")));
  if (!p) return fail(409, "wrong_status");
  const r = await provider.refund({ paymentId: p.id, ref: p.providerRef ?? "", amount: p.amount, currency: p.currency });
  if (!r.ok) return fail(502, "payment_failed");
  await tx.update(t.payments).set({ status: "refunded", updatedAt: new Date() }).where(eq(t.payments.id, p.id));
  await tx.update(t.orders).set({ status: "refunded", refundedAt: new Date() }).where(eq(t.orders.id, orderId));

  if (o.payoutId) {
    const share = o.foodTotal - o.commission;
    const [open] = await tx.update(t.payouts).set({ boxes: sql`${t.payouts.boxes} - ${o.qty}`, food: sql`${t.payouts.food} - ${o.foodTotal}`, commission: sql`${t.payouts.commission} - ${o.commission}`, net: sql`${t.payouts.net} - ${share}` })
      .where(and(eq(t.payouts.id, o.payoutId), eq(t.payouts.status, "pending"))).returning();
    if (!open) await tx.insert(t.payoutAdjustments).values({ shopId: o.shopId, orderId, amount: -share }).onConflictDoNothing();
  }
  const [offer] = await tx.select().from(t.offers).where(eq(t.offers.id, o.offerId));
  await notify(tx, [o.userId], "refunded", { titleEn: offer!.titleEn, titleAr: offer!.titleAr, total: o.total }, "/orders");
  return o;
}

export async function savings(userId: string) {
  const [r] = await db.select({ saved: sql<number>`coalesce(sum(${t.offers.usualPrice} * ${t.orders.qty} - ${t.orders.foodTotal}), 0)::int`, n: count() }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId))
    .where(and(eq(t.orders.userId, userId), inArray(t.orders.status, ["paid", "picked_up"])));
  return { savedTotal: r!.saved, orderCount: r!.n };
}

export async function releaseExpired() {
  const rows = await db.select({ id: t.orders.id }).from(t.orders).where(and(eq(t.orders.status, "held"), lt(t.orders.holdExpiresAt, new Date()))).limit(500);
  for (const r of rows) await db.transaction((tx) => release(tx, r.id, "expired"));
  if (rows.length) await offersChanged();
  return rows.length;
}
