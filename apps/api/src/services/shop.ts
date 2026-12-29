import type { OfferTimes, Allergen, Category, FoodIcon, Lang, MyShop, OrderStatus, PricePreview, ShopEarnings, ShopItem, ShopKind, ShopOfferView, ShopOrderRow, ShopToday } from "@daraj/shared";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, t } from "../db";
import { fail } from "../lib/errors";
import { ibanOk, prettyPhone, toE164 } from "../lib/phone";
import { buildSteps, commissionOf, stateOf, stepAt } from "../lib/pricing";
import { getSetting } from "../lib/settings";
import { addDays, atLocal, clock, clockLong, dateTime, dayKey, hhmmLabel, hourMinute, longDate, middayOf, weekday } from "../lib/time";
import { by, card, ctx, getOffer, offersChanged, ratingOf, type Ctx, type Joined, type ShopRow, type UserRow } from "./offers";
import { markPickedUp, readQr } from "./orders";
import { shopOf } from "./users";

/** Orders the shop is paid for. Someone who never came still pays, as the terms say. */
export const EARNING: OrderStatus[] = ["paid", "picked_up", "no_show"];

export async function myShop(user: UserRow, need: "owner" | "staff", active = false): Promise<ShopRow> {
  const s = await shopOf(user);
  if (!s) return fail(404, "not_found");
  if (need === "owner" && !s.isOwner) return fail(403, "forbidden");
  if (active && s.shop.status !== "approved") return fail(403, "shop_not_ready");
  return s.shop;
}

export type Register = { name: string; kind: ShopKind; crNumber: string; licenceNumber: string; iban: string; areaId: string; address: string; lat?: number; lng?: number; photoId?: string | null; phone?: string };

export async function register(user: UserRow, r: Register) {
  if (!ibanOk(r.iban)) return fail(400, "iban_invalid");
  const [area] = await db.select().from(t.areas).where(eq(t.areas.id, r.areaId));
  if (!area) return fail(400, "bad_request");
  if (r.photoId) {
    const [f] = await db.select().from(t.files).where(and(eq(t.files.id, r.photoId), eq(t.files.userId, user.id), eq(t.files.kind, "shop")));
    if (!f) return fail(400, "bad_request");
  }
  const existing = await shopOf(user);
  const values = {
    nameEn: r.name, nameAr: r.name, kind: r.kind, areaId: r.areaId, addressEn: r.address, addressAr: r.address, lat: r.lat ?? area.lat, lng: r.lng ?? area.lng,
    crNumber: r.crNumber, licenceNumber: r.licenceNumber, iban: r.iban.replace(/\s/g, "").toUpperCase(), photoId: r.photoId ?? null, phone: r.phone || user.phone,
  };
  if (existing) {
    // Sending again is allowed only while the team is waiting for better details.
    if (!existing.isOwner || !["needs_info", "pending"].includes(existing.shop.status)) return fail(409, "shop_exists");
    await db.update(t.shops).set({ ...values, status: "pending", reviewNote: null, licenceOkAt: null, ibanOkAt: null }).where(eq(t.shops.id, existing.shop.id));
  } else {
    const done = await db.insert(t.shops).values({ ...values, ownerId: user.id }).onConflictDoNothing().returning();
    if (!done.length) return fail(409, "shop_exists");
  }
}

export async function shopProfile(s: ShopRow, lang: Lang): Promise<MyShop> {
  const market = await getSetting("market");
  const tz = market.timezone;
  const [[area], staff, rating] = await Promise.all([
    db.select().from(t.areas).where(eq(t.areas.id, s.areaId)),
    db.select().from(t.shopStaff).where(eq(t.shopStaff.shopId, s.id)).orderBy(asc(t.shopStaff.createdAt)), ratingOf(s.id),
  ]);
  const l = (d: Date | null) => (d ? dateTime(d, tz, lang) : null);
  return {
    id: s.id, name: by(s, "name", lang), kind: s.kind, status: s.status, reviewNote: s.reviewNote, area: area ? `${by(area, "name", lang)}${lang === "ar" ? "،" : ","} ${by(area, "city", lang)}` : "", address: by(s, "address", lang),
    openTime: s.openTime, closeTime: s.closeTime, hoursLabel: lang === "ar" ? `من ${hhmmLabel(s.openTime, lang)} إلى ${hhmmLabel(s.closeTime, lang)}` : `${hhmmLabel(s.openTime, lang)} to ${hhmmLabel(s.closeTime, lang)}`,
    isOpen: s.isOpen, ...rating, ibanMasked: `${s.iban.slice(0, 4)} •••• ${s.iban.slice(-4)}`, licenceOk: !!s.licenceOkAt, remindDaily: s.remindDaily, phone: prettyPhone(s.phone, market.dial),
    timeline: { receivedLabel: l(s.createdAt)!, licenceLabel: l(s.licenceOkAt), visitLabel: l(s.visitDoneAt ?? s.visitAt), approvedLabel: l(s.approvedAt) },
    staff: staff.map((x) => ({ id: x.id, name: x.name, phone: prettyPhone(x.phone, market.dial) })),
  };
}

export type ShopPatch = { isOpen?: boolean; openTime?: string; closeTime?: string; remindDaily?: boolean; address?: string; iban?: string };
export async function updateShop(s: ShopRow, p: ShopPatch) {
  const set: Partial<typeof t.shops.$inferInsert> = {};
  for (const k of ["isOpen", "openTime", "closeTime", "remindDaily"] as const) if (p[k] !== undefined) Object.assign(set, { [k]: p[k] });
  if (p.address !== undefined) Object.assign(set, { addressEn: p.address, addressAr: p.address });
  if (p.iban !== undefined) {
    if (!ibanOk(p.iban)) return fail(400, "iban_invalid");
    // A new account has to be checked by the team again before the next payout.
    Object.assign(set, { iban: p.iban.replace(/\s/g, "").toUpperCase(), ibanOkAt: null });
  }
  if (Object.keys(set).length) await db.update(t.shops).set(set).where(eq(t.shops.id, s.id));
  await offersChanged();
}
export async function addStaff(s: ShopRow, phoneIn: string, name: string) {
  const phone = toE164(phoneIn, await getSetting("market"));
  const [owner] = await db.select({ id: t.shops.id }).from(t.shops).innerJoin(t.users, eq(t.users.id, t.shops.ownerId)).where(eq(t.users.phone, phone));
  const done = owner ? [] : await db.insert(t.shopStaff).values({ shopId: s.id, phone, name }).onConflictDoNothing().returning();
  if (!done.length) return fail(409, "staff_exists");
}
export const removeStaff = (s: ShopRow, id: string) => db.delete(t.shopStaff).where(and(eq(t.shopStaff.id, id), eq(t.shopStaff.shopId, s.id)));

export const commissionFor = (s: ShopRow, c: Ctx) => s.commissionPct ?? c.pricing.commissionPct;

async function offerView(j: Joined, c: Ctx): Promise<ShopOfferView> {
  const rows = await db.select({ step: t.orders.step, qty: sql<number>`sum(${t.orders.qty})::int`, food: sql<number>`sum(${t.orders.foodTotal})::int`, com: sql<number>`sum(${t.orders.commission})::int` }).from(t.orders)
    .where(and(eq(t.orders.offerId, j.offer.id), inArray(t.orders.status, EARNING))).groupBy(t.orders.step);
  const soldPerStep = j.offer.prices.map((_, i) => rows.find((r) => r.step === i)?.qty ?? 0);
  const food = rows.reduce((a, r) => a + r.food, 0);
  const com = rows.reduce((a, r) => a + r.com, 0);
  return { ...card(j, c, null), qtyTotal: j.offer.qtyTotal, sold: soldPerStep.reduce((a, b) => a + b, 0), soldPerStep, foodSold: food, commission: com, commissionPct: commissionFor(j.shop, c), net: food - com, held: j.offer.heldStep !== null, pickupEndLabel: clockLong(j.offer.pickupEnd, c.market.timezone, c.lang) };
}
const dayRange = (day: string, tz: string) => ({ from: atLocal(day, "00:00", tz), to: atLocal(addDays(day, 1), "00:00", tz) });

export async function sumBetween(shopId: string, from: Date, to: Date) {
  const [r] = await db.select({ boxes: sql<number>`coalesce(sum(${t.orders.qty}), 0)::int`, food: sql<number>`coalesce(sum(${t.orders.foodTotal}), 0)::int`, commission: sql<number>`coalesce(sum(${t.orders.commission}), 0)::int` }).from(t.orders)
    .where(and(eq(t.orders.shopId, shopId), inArray(t.orders.status, EARNING), gte(t.orders.paidAt, from), lt(t.orders.paidAt, to)));
  return { ...r!, net: r!.food - r!.commission };
}

const shopOffers = (shopId: string) =>
  db.select({ offer: t.offers, shop: t.shops, area: t.areas }).from(t.offers).innerJoin(t.shops, eq(t.shops.id, t.offers.shopId)).innerJoin(t.areas, eq(t.areas.id, t.shops.areaId)).where(eq(t.offers.shopId, shopId)).orderBy(desc(t.offers.startsAt)).$dynamic();

export async function today(s: ShopRow, lang: Lang): Promise<ShopToday> {
  const c = await ctx(lang);
  const tz = c.market.timezone;
  const { from, to } = dayRange(dayKey(c.now, tz), tz);
  const [sum, recent, waiting] = await Promise.all([
    sumBetween(s.id, from, to), shopOffers(s.id).limit(10),
    db.select({ until: t.offers.pickupEnd }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).where(and(eq(t.orders.shopId, s.id), eq(t.orders.status, "paid"))).orderBy(asc(t.offers.pickupEnd)),
  ]);
  const open = recent.filter((j) => j.offer.status !== "ended" && j.offer.pickupEnd > c.now);
  return {
    shop: { id: s.id, name: by(s, "name", lang), isOpen: s.isOpen, status: s.status }, dateLabel: longDate(c.now, tz, lang), netToday: sum.net, boxesToday: sum.boxes,
    offers: await Promise.all(open.map((j) => offerView(j, c))), toPickUp: waiting.length, pickupUntilLabel: waiting[0] ? clock(waiting[0].until, tz) : null, canRepeat: recent.some((j) => j.offer.startsAt < from),
  };
}
export async function shopOffer(s: ShopRow, id: string, lang: Lang) {
  const j = await getOffer(id);
  if (j.shop.id !== s.id) return fail(404, "not_found");
  return offerView(j, await ctx(lang));
}

export async function items(s: ShopRow, lang: Lang): Promise<ShopItem[]> {
  return (await db.select().from(t.shopItems).where(eq(t.shopItems.shopId, s.id)).orderBy(asc(t.shopItems.createdAt)))
    .map((i) => ({ id: i.id, title: by(i, "title", lang), icon: i.icon, contents: by(i, "contents", lang), category: i.category, veg: i.veg, usualPrice: i.usualPrice, allergens: i.allergens as Allergen[] }));
}

export async function preview(s: ShopRow, first: number, last: number, start: string, lang: Lang): Promise<PricePreview> {
  const c = await ctx(lang);
  if (last >= first) return fail(400, "price_order");
  const pct = commissionFor(s, c);
  const [h = 0, m = 0] = start.split(":").map(Number);
  const steps = buildSteps(first, last, c.pricing.stepCount).map((price, i) => {
    const at = (h * 60 + m + i * c.pricing.stepMinutes) % 1440;
    return { price, label: `${Math.floor(at / 60) % 12 || 12}:${String(at % 60).padStart(2, "0")}` };
  });
  return { steps, netMin: last - commissionOf(last, pct), netMax: first - commissionOf(first, pct), commissionPct: pct };
}

/** Times to start from on the "new offer" page, so an offer posted late in the evening is right without changing anything. */
export async function offerTimes(): Promise<OfferTimes> {
  const c = await ctx("en");
  const [h = 0, m = 0] = hourMinute(c.now, c.market.timezone).split(":").map(Number);
  const soon = Math.ceil((h * 60 + m) / 5) * 5;
  const start = Math.max(19 * 60, soon >= 1440 ? h * 60 + m : soon);
  const end = start + (c.pricing.stepCount - 1) * c.pricing.stepMinutes + 60;
  const text = (x: number) => `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
  return { madeAt: text(start - 300), start: text(start), pickupEnd: text(end), eatBefore: text(end + 90) };
}

export type NewOffer = {
  itemId?: string | null; title: string; contents: string; icon: FoodIcon; category: Category; veg: boolean; allergens: Allergen[]; qty: number; usualPrice: number;
  madeAt: string; eatBefore: string; start: string; pickupEnd: string; firstPrice: number; lastPrice: number;
};
export async function postOffer(s: ShopRow, o: NewOffer) {
  const c = await ctx("en");
  const tz = c.market.timezone;
  if (!(o.lastPrice < o.firstPrice && o.firstPrice < o.usualPrice)) return fail(400, "price_order");
  const day = dayKey(c.now, tz);
  // Times are given as a clock. Anything "before" the start belongs to the next day, so late shops can close after midnight.
  let startsAt = atLocal(day, o.start, tz);
  if (startsAt.getTime() < c.now.getTime() - 60 * 60_000) return fail(400, "time_order", { details: { field: "start" } });
  // A start time that has just passed means "now".
  if (startsAt < c.now) startsAt = c.now;
  const after = (hhmm: string) => { const d = atLocal(day, hhmm, tz); return d <= startsAt ? atLocal(addDays(day, 1), hhmm, tz) : d; };
  const pickupEnd = after(o.pickupEnd);
  const eatBefore = after(o.eatBefore);
  let madeAt = atLocal(day, o.madeAt, tz);
  if (madeAt > startsAt) madeAt = atLocal(addDays(day, -1), o.madeAt, tz);
  const stepsEnd = startsAt.getTime() + (c.pricing.stepCount - 1) * c.pricing.stepMinutes * 60_000;
  if (pickupEnd.getTime() <= stepsEnd + c.pricing.lastBuyMinutes * 60_000 || eatBefore < pickupEnd || pickupEnd.getTime() - startsAt.getTime() > 12 * 3_600_000) return fail(400, "time_order");

  // Keep both languages when the shop posts one of its regular items unchanged.
  const [item] = o.itemId ? await db.select().from(t.shopItems).where(and(eq(t.shopItems.id, o.itemId), eq(t.shopItems.shopId, s.id))) : [];
  const text = {
    titleEn: item && [item.titleEn, item.titleAr].includes(o.title) ? item.titleEn : o.title, titleAr: item && [item.titleEn, item.titleAr].includes(o.title) ? item.titleAr : o.title,
    contentsEn: item && [item.contentsEn, item.contentsAr].includes(o.contents) ? item.contentsEn : o.contents, contentsAr: item && [item.contentsEn, item.contentsAr].includes(o.contents) ? item.contentsAr : o.contents,
  };
  const facts = { ...text, icon: o.icon, category: o.category, veg: o.veg, allergens: o.allergens, usualPrice: o.usualPrice };
  const id = await db.transaction(async (tx) => {
    if (!item) await tx.insert(t.shopItems).values({ shopId: s.id, ...facts });
    const [row] = await tx.insert(t.offers).values({ shopId: s.id, ...facts, prices: buildSteps(o.firstPrice, o.lastPrice, c.pricing.stepCount), stepMinutes: c.pricing.stepMinutes, qtyTotal: o.qty, qtyLeft: o.qty, madeAt, eatBefore, startsAt, pickupEnd }).returning({ id: t.offers.id });
    return row!.id;
  });
  await offersChanged();
  return id;
}

/** Posts the last offer again with the same food, prices and times. If its start time has passed, it starts now. */
export async function repeatOffer(s: ShopRow) {
  const c = await ctx("en");
  const tz = c.market.timezone;
  const [last] = await db.select().from(t.offers).where(and(eq(t.offers.shopId, s.id), lt(t.offers.startsAt, dayRange(dayKey(c.now, tz), tz).from))).orderBy(desc(t.offers.startsAt)).limit(1);
  if (!last) return fail(404, "nothing_to_repeat");
  const usual = atLocal(dayKey(c.now, tz), hourMinute(last.startsAt, tz), tz);
  const startsAt = usual > c.now ? usual : c.now;
  const move = (d: Date) => new Date(startsAt.getTime() + d.getTime() - last.startsAt.getTime());
  const [row] = await db.insert(t.offers).values({
    shopId: s.id, titleEn: last.titleEn, titleAr: last.titleAr, contentsEn: last.contentsEn, contentsAr: last.contentsAr, icon: last.icon, category: last.category, veg: last.veg, allergens: last.allergens,
    usualPrice: last.usualPrice, prices: last.prices, stepMinutes: last.stepMinutes, qtyTotal: last.qtyTotal, qtyLeft: last.qtyTotal, startsAt, madeAt: move(last.madeAt), eatBefore: move(last.eatBefore), pickupEnd: move(last.pickupEnd),
  }).returning({ id: t.offers.id });
  await offersChanged();
  return row!.id;
}

export async function changeOffer(s: ShopRow, id: string, act: { stock?: 1 | -1; hold?: boolean; end?: boolean }, lang: Lang) {
  const c = await ctx(lang);
  const { offer: o, shop } = await getOffer(id);
  if (shop.id !== s.id) return fail(404, "not_found");
  const state = stateOf(o, c.now, c.pricing.lastBuyMinutes);
  if (state === "ended") return fail(409, "offer_closed");
  if (act.end) await db.update(t.offers).set({ status: "ended", endedAt: c.now }).where(eq(t.offers.id, id));
  if (act.hold !== undefined) {
    if (act.hold) await db.update(t.offers).set({ heldStep: stepAt(o, c.now) }).where(eq(t.offers.id, id));
    else if (o.heldStep !== null) {
      // Carry on from the held price, one full step from now.
      await db.update(t.offers).set({ heldStep: null, startsAt: new Date(c.now.getTime() - o.heldStep * o.stepMinutes * 60_000) }).where(eq(t.offers.id, id));
    }
  }
  if (act.stock) {
    // Boxes sold over the counter leave both numbers, so "sold in the app" stays right.
    const n = act.stock;
    const [ok] = await db.update(t.offers).set({ qtyLeft: sql`${t.offers.qtyLeft} + ${n}`, qtyTotal: sql`${t.offers.qtyTotal} + ${n}`, soldOutAt: sql`case when ${t.offers.qtyLeft} + ${n} = 0 then now() else null end` })
      .where(and(eq(t.offers.id, id), gte(sql`${t.offers.qtyLeft} + ${n}`, 0), lt(t.offers.qtyTotal, 500))).returning();
    if (!ok) return fail(409, "not_enough");
  }
  await offersChanged();
  return shopOffer(s, id, lang);
}

export async function shopOrders(s: ShopRow, lang: Lang): Promise<{ waiting: ShopOrderRow[]; done: ShopOrderRow[] }> {
  const c = await ctx(lang);
  const tz = c.market.timezone;
  const { from } = dayRange(dayKey(c.now, tz), tz);
  const rows = await db.select({ o: t.orders, offer: t.offers, name: t.users.name }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).innerJoin(t.users, eq(t.users.id, t.orders.userId))
    .where(and(eq(t.orders.shopId, s.id), sql`(${t.orders.status} = 'paid' or (${t.orders.status} = 'picked_up' and ${t.orders.pickedUpAt} >= ${from}))`)).orderBy(desc(t.orders.paidAt)).limit(300);
  const list = rows.map(({ o, offer, name }) => ({ id: o.id, code: o.code ?? "", name: (name ?? "").split(" ")[0] || "—", qty: o.qty, foodTotal: o.foodTotal, status: o.status, timeLabel: o.pickedUpAt ? clock(o.pickedUpAt, tz) : null, title: by(offer, "title", lang), icon: offer.icon }));
  return { waiting: list.filter((x) => x.status === "paid"), done: list.filter((x) => x.status === "picked_up") };
}

export async function checkCode(s: ShopRow, input: { code?: string; qr?: string }, lang: Lang): Promise<ShopOrderRow> {
  const qr = input.qr ? readQr(input.qr) : null;
  if (!input.code && (!qr || !/^[0-9a-f-]{36}$/.test(qr.id))) return fail(404, "code_wrong");
  const [r] = await db.select({ o: t.orders, offer: t.offers, name: t.users.name }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).innerJoin(t.users, eq(t.users.id, t.orders.userId))
    .where(and(eq(t.orders.shopId, s.id), eq(t.orders.status, "paid"), qr ? eq(t.orders.id, qr.id) : eq(t.orders.code, input.code!)));
  if (!r || (qr && !qr.valid(r.o))) return fail(404, "code_wrong");
  return { id: r.o.id, code: r.o.code!, name: (r.name ?? "").split(" ")[0] || "—", qty: r.o.qty, foodTotal: r.o.foodTotal, status: r.o.status, timeLabel: null, title: by(r.offer, "title", lang), icon: r.offer.icon };
}
export const handOver = (s: ShopRow, orderId: string) => markPickedUp({ orderId, shopId: s.id });

export async function earnings(s: ShopRow, lang: Lang): Promise<ShopEarnings> {
  const c = await ctx(lang);
  const tz = c.market.timezone;
  const now = dayKey(c.now, tz);
  const list = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
  const sums = await Promise.all(list.map((d) => { const r = dayRange(d, tz); return sumBetween(s.id, r.from, r.to); }));
  const t0 = sums[6]!;
  return { total7: sums.reduce((a, x) => a + x.net, 0), days: list.map((d, i) => ({ label: weekday(middayOf(d, tz), tz, lang), net: sums[i]!.net, today: i === 6 })), arrivesTomorrow: t0.net, today: { ...t0, commissionPct: commissionFor(s, c) } };
}

/** A plain statement of the last 30 days that opens in Excel. */
export async function statement(s: ShopRow, lang: Lang) {
  const c = await ctx(lang);
  const rows = await db.select({ o: t.orders, offer: t.offers }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).where(and(eq(t.orders.shopId, s.id), inArray(t.orders.status, EARNING), gte(t.orders.paidAt, new Date(c.now.getTime() - 30 * 86_400_000)))).orderBy(asc(t.orders.paidAt));
  const head = lang === "ar" ? ["التاريخ", "الرمز", "الصنف", "الكمية", "قيمة المبيعات", "العمولة", "لك"] : ["Date", "Code", "Item", "Boxes", "Food sold", "Commission", "You get"];
  return csv([head, ...rows.map(({ o, offer }) => [dayKey(o.paidAt!, c.market.timezone), o.code ?? "", by(offer, "title", lang), o.qty, (o.foodTotal / 100).toFixed(2), (o.commission / 100).toFixed(2), ((o.foodTotal - o.commission) / 100).toFixed(2)])]);
}
/** Cells that start like a formula are made harmless before Excel sees them. */
export const csv = (rows: (string | number)[][]) =>
  "\uFEFF" + rows.map((r) => r.map((v) => { const x = String(v); const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(x) ? `'${x}` : x; return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; }).join(",")).join("\r\n");
