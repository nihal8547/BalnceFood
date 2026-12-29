import { and, eq, gt, inArray, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { config } from "../config";
import { db, t } from "../db";
import { priceAt, stateOf } from "../lib/pricing";
import { redis } from "../lib/redis";
import { addDays, clock, dayKey, hourMinute, metres } from "../lib/time";
import { closeDay } from "./admin";
import { notify } from "./notify";
import { ctx, offersChanged } from "./offers";
import { releaseExpired } from "./orders";

/** Quiet hours, 10 pm to 8 am. Reminders about food already paid for still go out. */
export const isQuiet = (hhmm: string) => hhmm >= "22:00" || hhmm < "08:00";

/** All timed work. Runs every 15 seconds on one server at a time, and is safe to run again. */
export async function tick() {
  const c = await ctx("en");
  const { now } = c;
  const tz = c.market.timezone;
  const quiet = isQuiet(hourMinute(now, tz));

  await releaseExpired();

  // Finished offers, and paid orders nobody came for.
  const over = await db.update(t.offers).set({ status: "ended", endedAt: now }).where(and(ne(t.offers.status, "ended"), lte(t.offers.pickupEnd, now))).returning({ id: t.offers.id });
  await db.update(t.orders).set({ status: "no_show" }).where(and(eq(t.orders.status, "paid"), inArray(t.orders.offerId, db.select({ id: t.offers.id }).from(t.offers).where(lt(t.offers.pickupEnd, new Date(now.getTime() - 30 * 60_000))))));

  // Price alerts.
  const waiting = await db.select({ a: t.priceAlerts, o: t.offers, s: t.shops, u: t.users }).from(t.priceAlerts).innerJoin(t.offers, eq(t.offers.id, t.priceAlerts.offerId)).innerJoin(t.shops, eq(t.shops.id, t.offers.shopId)).innerJoin(t.users, eq(t.users.id, t.priceAlerts.userId))
    .where(and(isNull(t.priceAlerts.sentAt), eq(t.offers.status, "live"), gt(t.offers.pickupEnd, now), eq(t.users.alertPrice, true))).limit(5_000);
  for (const { a, o, s, u } of waiting) {
    if (stateOf(o, now, c.pricing.lastBuyMinutes) !== "live" || (quiet && u.quietNight)) continue;
    const price = priceAt(o, now);
    if (a.kind === "price" ? price > (a.price ?? 0) : o.qtyLeft !== 1) continue;
    await db.transaction(async (tx) => {
      const [mine] = await tx.update(t.priceAlerts).set({ sentAt: now }).where(and(eq(t.priceAlerts.id, a.id), isNull(t.priceAlerts.sentAt))).returning();
      if (mine) await notify(tx, [u.id], a.kind, { titleEn: o.titleEn, titleAr: o.titleAr, shopEn: s.nameEn, shopAr: s.nameAr, price, left: o.qtyLeft }, `/offer/${o.id}`);
    });
  }

  // New offers: tell people who saved the shop, who want every nearby offer, or who asked to know when offers start.
  const fresh = await db.select({ o: t.offers, s: t.shops }).from(t.offers).innerJoin(t.shops, eq(t.shops.id, t.offers.shopId)).where(and(eq(t.offers.status, "live"), isNull(t.offers.announcedAt), lte(t.offers.startsAt, now), gt(t.offers.pickupEnd, now), eq(t.shops.status, "approved"))).limit(200);
  for (const { o, s } of fresh) {
    await db.transaction(async (tx) => {
      const [mine] = await tx.update(t.offers).set({ announcedAt: now }).where(and(eq(t.offers.id, o.id), isNull(t.offers.announcedAt))).returning();
      if (!mine) return;
      const p = { titleEn: o.titleEn, titleAr: o.titleAr, shopEn: s.nameEn, shopAr: s.nameAr, price: priceAt(o, now) };
      const awake = quiet ? eq(t.users.quietNight, false) : undefined;
      const saved = (await tx.select({ id: t.users.id }).from(t.savedShops).innerJoin(t.users, eq(t.users.id, t.savedShops.userId)).where(and(eq(t.savedShops.shopId, s.id), eq(t.users.alertSaved, true), awake))).map((x) => x.id);
      await notify(tx, saved, "saved_offer", p, `/offer/${o.id}`);
      // About 11 km each way; the exact distance is checked below.
      const place = sql`coalesce(${t.users.lat}, ${t.areas.lat}) between ${s.lat - 0.1} and ${s.lat + 0.1} and coalesce(${t.users.lng}, ${t.areas.lng}) between ${s.lng - 0.1} and ${s.lng + 0.1}`;
      const close = await tx.select({ id: t.users.id, lat: sql<number>`coalesce(${t.users.lat}, ${t.areas.lat})`, lng: sql<number>`coalesce(${t.users.lng}, ${t.areas.lng})`, r: t.users.radiusM, nearby: t.users.alertNearby, start: t.startAlerts.userId }).from(t.users)
        .leftJoin(t.areas, eq(t.areas.id, t.users.areaId)).leftJoin(t.startAlerts, eq(t.startAlerts.userId, t.users.id)).where(and(place, awake, sql`(${t.users.alertNearby} or ${t.startAlerts.userId} is not null)`)).limit(20_000);
      const inReach = close.filter((u) => metres(u, s) <= u.r);
      const start = inReach.filter((u) => u.start).map((u) => u.id);
      await notify(tx, start, "offers_started", p, "/home");
      if (start.length) await tx.delete(t.startAlerts).where(inArray(t.startAlerts.userId, start));
      await notify(tx, inReach.filter((u) => u.nearby && !u.start && !saved.includes(u.id)).map((u) => u.id), "nearby_offer", p, `/offer/${o.id}`);
    });
  }

  // Half an hour before pickup ends.
  const ending = await db.select({ x: t.orders, o: t.offers, s: t.shops }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).innerJoin(t.shops, eq(t.shops.id, t.orders.shopId)).innerJoin(t.users, eq(t.users.id, t.orders.userId))
    .where(and(eq(t.orders.status, "paid"), isNull(t.orders.pickupReminderAt), gt(t.offers.pickupEnd, now), lte(t.offers.pickupEnd, new Date(now.getTime() + 30 * 60_000)), eq(t.users.alertPickup, true))).limit(2_000);
  for (const { x, o, s } of ending) {
    const [mine] = await db.update(t.orders).set({ pickupReminderAt: now }).where(and(eq(t.orders.id, x.id), isNull(t.orders.pickupReminderAt))).returning();
    if (mine) await notify(db, [x.userId], "pickup_ending", { titleEn: o.titleEn, titleAr: o.titleAr, shopEn: s.nameEn, shopAr: s.nameAr, until: clock(o.pickupEnd, tz), code: x.code ?? "" }, `/order/${x.id}`);
  }

  // Once a day: shops are reminded at 6 pm, and yesterday is closed for payouts just after midnight.
  const day = dayKey(now, tz);
  if (hourMinute(now, tz) >= "18:00" && (await redis.set(`daily:remind:${day}`, "1", "EX", 90_000, "NX"))) {
    const list = await db.select({ id: t.shops.ownerId }).from(t.shops).where(and(eq(t.shops.status, "approved"), eq(t.shops.remindDaily, true), sql`not exists (select 1 from ${t.offers} where ${t.offers.shopId} = ${t.shops.id} and ${t.offers.status} = 'live' and ${t.offers.pickupEnd} > now())`));
    await notify(db, list.map((x) => x.id), "shop_remind", {}, "/shop/new");
  }
  if (await redis.set(`daily:payout:${day}`, "1", "EX", 90_000, "NX")) {
    try {
      for (const n of [3, 2, 1]) await closeDay(addDays(day, -n));
      await db.delete(t.sessions).where(lt(t.sessions.expiresAt, now));
      await db.delete(t.otpLog).where(lt(t.otpLog.createdAt, new Date(now.getTime() - 30 * 86_400_000)));
    } catch (e) {
      await redis.del(`daily:payout:${day}`); // try again on the next tick
      throw e;
    }
  }
  if (over.length || fresh.length) await offersChanged();
  if (config.DEMO_MODE) await (await import("../db/demo")).keepDemoOffers();
}
