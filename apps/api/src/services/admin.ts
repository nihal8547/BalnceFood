import type { AdminComplaint, AdminCustomerRow, AdminMe, AdminOfferRow, AdminOrderRow, AdminRole, AdminShopDetail, AdminShopRow, AdminToday, AdminUserRow, AuditRow, Lang, OrderStatus, OtpLogRow, OtpSettings, PayoutRow, Permission, ShopStatus } from "@daraj/shared";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, t, type Tx } from "../db";
import { digits, open, seal } from "../lib/crypto";
import { fail } from "../lib/errors";
import { sendOtp } from "../lib/otpProvider";
import { prettyPhone, toE164 } from "../lib/phone";
import { priceAt, stateOf } from "../lib/pricing";
import { dropCache } from "../lib/redis";
import { getSetting, saveSetting, type OtpConfig } from "../lib/settings";
import { addDays, atLocal, clockLong, dateTime, dayKey, middayOf, shortDate, weekday } from "../lib/time";
import { hashPassword } from "./auth";
import { notify } from "./notify";
import { by, ctx, offersChanged, ratingOf, type ShopRow } from "./offers";
import { refund } from "./orders";
import { csv, EARNING } from "./shop";

export type AdminRow = typeof t.admins.$inferSelect;
export const adminMe = (a: AdminRow): AdminMe => ({ id: a.id, name: a.name, email: a.email, role: a.role, permissions: a.permissions as Permission[], mustChangePassword: a.mustChangePassword });
export const audit = (a: AdminRow, action: string, target = "", detail = "", tx: Tx | typeof db = db) => tx.insert(t.auditLog).values({ adminId: a.id, adminName: a.name, action, target, detail });

const range = (day: string, tz: string) => ({ from: atLocal(day, "00:00", tz), to: atLocal(addDays(day, 1), "00:00", tz) });

export async function today(lang: Lang): Promise<AdminToday> {
  const c = await ctx(lang);
  const tz = c.market.timezone;
  const day = dayKey(c.now, tz);
  const { from, to } = range(day, tz);
  const weekFrom = atLocal(addDays(day, -6), "00:00", tz);
  const dayExpr = sql<string>`to_char(${t.orders.paidAt} at time zone ${sql.raw(`'${tz.replace(/[^\w/+-]/g, "")}'`)}, 'YYYY-MM-DD')`;
  const sold = and(inArray(t.orders.status, EARNING), gte(t.orders.paidAt, from), lt(t.orders.paidAt, to));
  const [[sum], steps, [listed], week, [open], [newShops], [due]] = await Promise.all([
    db.select({ boxes: sql<number>`coalesce(sum(${t.orders.qty}),0)::int`, food: sql<number>`coalesce(sum(${t.orders.foodTotal}),0)::int`, income: sql<number>`coalesce(sum(${t.orders.commission} + ${t.orders.fee}),0)::int`, shops: sql<number>`count(distinct ${t.orders.shopId})::int` }).from(t.orders).where(sold),
    db.select({ step: t.orders.step, n: sql<number>`sum(${t.orders.qty})::int` }).from(t.orders).where(sold).groupBy(t.orders.step),
    db.select({ total: sql<number>`coalesce(sum(${t.offers.qtyTotal}),0)::int`, left: sql<number>`coalesce(sum(${t.offers.qtyLeft}),0)::int`, shops: sql<number>`count(distinct ${t.offers.shopId})::int` }).from(t.offers).where(and(gte(t.offers.startsAt, from), lt(t.offers.startsAt, to))),
    db.select({ day: dayExpr, boxes: sql<number>`sum(${t.orders.qty})::int`, food: sql<number>`sum(${t.orders.foodTotal})::int` }).from(t.orders).where(and(inArray(t.orders.status, EARNING), gte(t.orders.paidAt, weekFrom))).groupBy(sql`1`),
    db.select({ n: count(), oldest: sql<string | null>`min(${t.complaints.createdAt})` }).from(t.complaints).where(eq(t.complaints.status, "open")),
    db.select({ n: count() }).from(t.shops).where(eq(t.shops.status, "pending")),
    db.select({ n: count() }).from(t.payouts).where(eq(t.payouts.status, "pending")),
  ]);
  const max = Math.max(c.pricing.stepCount, ...steps.map((s) => s.step + 1));
  return {
    dateLabel: dateTime(c.now, tz, lang), boxes: sum!.boxes, food: sum!.food, income: sum!.income, activeShops: listed!.shops,
    soldPct: listed!.total ? Math.round(((listed!.total - listed!.left) / listed!.total) * 100) : 0,
    perStep: Array.from({ length: max }, (_, i) => steps.find((s) => s.step === i)?.n ?? 0),
    week: Array.from({ length: 7 }, (_, i) => { const d = addDays(day, i - 6); const w = week.find((x) => x.day === d); return { label: weekday(middayOf(d, tz), tz, lang), boxes: w?.boxes ?? 0, food: w?.food ?? 0 }; }),
    attention: { complaints: open!.n, oldestComplaintHours: open!.oldest ? Math.floor((c.now.getTime() - new Date(open!.oldest).getTime()) / 3_600_000) : 0, newShops: newShops!.n, payouts: due!.n },
  };
}

/* ---------- shops ---------- */
const shopJoin = () => db.select({ shop: t.shops, area: t.areas }).from(t.shops).innerJoin(t.areas, eq(t.areas.id, t.shops.areaId)).$dynamic();
const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
async function shopRow(r: { shop: ShopRow; area: typeof t.areas.$inferSelect }, lang: Lang, tz: string): Promise<AdminShopRow> {
  return { id: r.shop.id, name: by(r.shop, "name", lang), area: by(r.area, "name", lang), licenceOk: !!r.shop.licenceOkAt, status: r.shop.status, rating: (await ratingOf(r.shop.id)).rating, createdLabel: shortDate(r.shop.createdAt, tz, lang) };
}
export async function shops(lang: Lang, q: string, status?: ShopStatus) {
  const { market } = await ctx(lang);
  const order = sql`case ${t.shops.status} when 'pending' then 0 when 'needs_info' then 1 when 'approved' then 2 when 'paused' then 3 else 4 end`;
  const rows = await shopJoin().where(and(status ? eq(t.shops.status, status) : undefined, q ? or(ilike(t.shops.nameEn, like(q)), ilike(t.shops.nameAr, like(q)), ilike(t.shops.phone, like(q))) : undefined)).orderBy(order, desc(t.shops.createdAt)).limit(300);
  return Promise.all(rows.map((r) => shopRow(r, lang, market.timezone)));
}
async function oneShop(id: string) {
  const [r] = await shopJoin().where(eq(t.shops.id, id));
  return r ?? fail(404, "not_found");
}
export async function shopDetail(id: string, lang: Lang): Promise<AdminShopDetail> {
  const { market } = await ctx(lang);
  const r = await oneShop(id);
  const s = r.shop;
  const [[owner], [sales]] = await Promise.all([
    db.select().from(t.users).where(eq(t.users.id, s.ownerId)),
    db.select({ orders: count(), food: sql<number>`coalesce(sum(${t.orders.foodTotal}),0)::int` }).from(t.orders).where(and(eq(t.orders.shopId, id), inArray(t.orders.status, EARNING))),
  ]);
  const visit = s.visitDoneAt ?? s.visitAt;
  return {
    ...(await shopRow(r, lang, market.timezone)), nameEn: s.nameEn, nameAr: s.nameAr, kind: s.kind, address: by(s, "address", lang), phone: prettyPhone(s.phone, market.dial), ownerName: owner!.name, ownerPhone: prettyPhone(owner!.phone, market.dial),
    crNumber: s.crNumber, licenceNumber: s.licenceNumber, iban: s.iban, ibanOk: !!s.ibanOkAt, visitLabel: visit ? dateTime(visit, market.timezone, lang) : null, visitDone: !!s.visitDoneAt, reviewNote: s.reviewNote,
    photoId: s.photoId, lat: s.lat, lng: s.lng, commissionPct: s.commissionPct, sales: sales!,
  };
}
export type ShopAction = { licenceOk?: boolean; ibanOk?: boolean; visitAt?: string | null; visitDone?: boolean; status?: ShopStatus; note?: string; nameEn?: string; nameAr?: string; commissionPct?: number | null };
export async function changeShop(a: AdminRow, id: string, p: ShopAction) {
  const { shop: s } = await oneShop(id);
  const now = new Date();
  const set: Partial<typeof t.shops.$inferInsert> = {};
  if (p.licenceOk !== undefined) set.licenceOkAt = p.licenceOk ? now : null;
  if (p.ibanOk !== undefined) set.ibanOkAt = p.ibanOk ? now : null;
  if (p.visitAt !== undefined) set.visitAt = p.visitAt ? new Date(p.visitAt) : null;
  if (p.visitDone !== undefined) set.visitDoneAt = p.visitDone ? now : null;
  if (p.nameEn) set.nameEn = p.nameEn;
  if (p.nameAr) set.nameAr = p.nameAr;
  if (p.commissionPct !== undefined) {
    // Money terms belong to the super admin.
    if (a.role !== "super_admin") return fail(403, "forbidden");
    set.commissionPct = p.commissionPct;
  }
  if (p.status && p.status !== s.status) {
    const licence = set.licenceOkAt !== undefined ? set.licenceOkAt : s.licenceOkAt;
    const iban = set.ibanOkAt !== undefined ? set.ibanOkAt : s.ibanOkAt;
    if (p.status === "approved" && (!licence || !iban)) return fail(409, "not_reviewed");
    set.status = p.status;
    set.reviewNote = p.note ?? null;
    if (p.status === "approved") set.approvedAt = s.approvedAt ?? now;
  }
  await db.transaction(async (tx) => {
    if (Object.keys(set).length) await tx.update(t.shops).set(set).where(eq(t.shops.id, id));
    if (set.status && set.status !== "pending") await notify(tx, [s.ownerId], "shop_status", { status: set.status, note: p.note ?? "" }, "/shop");
    if (set.status === "approved") await tx.update(t.offers).set({ status: "live" }).where(and(eq(t.offers.shopId, id), eq(t.offers.status, "paused")));
    await audit(a, set.status ? `shop.${set.status}` : "shop.edit", s.nameEn, p.note ?? Object.keys(set).join(", "), tx);
  });
  await offersChanged();
  await dropCache("areas");
}

/* ---------- offers and orders ---------- */
export async function offers(lang: Lang, scope: "live" | "past"): Promise<AdminOfferRow[]> {
  const c = await ctx(lang);
  const live = and(ne(t.offers.status, "ended"), gte(t.offers.pickupEnd, c.now));
  const rows = await db.select({ o: t.offers, s: t.shops }).from(t.offers).innerJoin(t.shops, eq(t.shops.id, t.offers.shopId)).where(scope === "live" ? live : sql`not (${live})`).orderBy(desc(t.offers.startsAt)).limit(200);
  return rows.map(({ o, s }) => ({ id: o.id, shop: by(s, "name", lang), title: by(o, "title", lang), icon: o.icon, price: priceAt(o, c.now), steps: o.prices, left: o.qtyLeft, total: o.qtyTotal, state: stateOf(o, c.now, c.pricing.lastBuyMinutes), endsLabel: scope === "live" ? clockLong(o.pickupEnd, c.market.timezone, lang) : shortDate(o.startsAt, c.market.timezone, lang) }));
}
export async function setOfferStatus(a: AdminRow, id: string, status: "live" | "paused" | "ended") {
  const [o] = await db.update(t.offers).set({ status, endedAt: status === "ended" ? new Date() : null }).where(and(eq(t.offers.id, id), ne(t.offers.status, "ended"))).returning();
  if (!o) return fail(409, "offer_closed");
  await audit(a, `offer.${status}`, o.titleEn);
  await offersChanged();
}
export async function orders(lang: Lang, q: string, status: OrderStatus | undefined, page: number): Promise<{ rows: AdminOrderRow[]; more: boolean }> {
  const { market } = await ctx(lang);
  const rows = await db.select({ o: t.orders, offer: t.offers, s: t.shops, u: t.users }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).innerJoin(t.shops, eq(t.shops.id, t.orders.shopId)).innerJoin(t.users, eq(t.users.id, t.orders.userId))
    .where(and(status ? eq(t.orders.status, status) : inArray(t.orders.status, ["paid", "picked_up", "refunded", "no_show"]), q ? or(eq(t.orders.code, q), ilike(t.users.name, like(q)), ilike(t.users.phone, like(q.replace(/\s/g, ""))), ilike(t.shops.nameEn, like(q)), ilike(t.shops.nameAr, like(q))) : undefined))
    .orderBy(desc(t.orders.createdAt)).limit(51).offset(page * 50);
  return { more: rows.length > 50, rows: rows.slice(0, 50).map(({ o, offer, s, u }) => ({ id: o.id, code: o.code, customer: u.name ?? "—", phone: prettyPhone(u.phone, market.dial), shop: by(s, "name", lang), title: by(offer, "title", lang), qty: o.qty, total: o.total, status: o.status, dateLabel: dateTime(o.paidAt ?? o.createdAt, market.timezone, lang) })) };
}
export async function refundOrder(a: AdminRow, id: string, note: string) {
  await db.transaction(async (tx) => {
    const o = await refund(tx, id);
    await tx.update(t.complaints).set({ status: "refunded", resolution: note, resolvedBy: a.id, resolvedAt: new Date() }).where(and(eq(t.complaints.orderId, id), eq(t.complaints.status, "open")));
    await audit(a, "order.refund", o.code ?? o.id, note, tx);
  });
}

/* ---------- complaints ---------- */
export async function complaints(lang: Lang, scope: "open" | "closed"): Promise<AdminComplaint[]> {
  const c = await ctx(lang);
  const tz = c.market.timezone;
  const rows = await db.select({ x: t.complaints, o: t.orders, offer: t.offers, s: t.shops, u: t.users }).from(t.complaints).innerJoin(t.orders, eq(t.orders.id, t.complaints.orderId)).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).innerJoin(t.shops, eq(t.shops.id, t.complaints.shopId)).innerJoin(t.users, eq(t.users.id, t.complaints.userId))
    .where(scope === "open" ? eq(t.complaints.status, "open") : ne(t.complaints.status, "open")).orderBy(scope === "open" ? asc(t.complaints.createdAt) : desc(t.complaints.resolvedAt)).limit(200);
  const paused = new Set((await db.selectDistinct({ id: t.offers.shopId }).from(t.offers).where(eq(t.offers.status, "paused"))).map((r) => r.id));
  return rows.map(({ x, o, offer, s, u }) => {
    const min = Math.max(0, Math.floor((c.now.getTime() - x.createdAt.getTime()) / 60_000));
    const h = Math.floor(min / 60);
    const ageLabel = lang === "ar" ? (min < 60 ? `${min} دقيقة` : h < 48 ? `${h} ساعة` : `${Math.floor(h / 24)} يوم`) : min < 60 ? `${min} min` : h < 48 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.floor(h / 24)} days`;
    return {
      id: x.id, reason: x.reason, status: x.status, ageMinutes: min, ageLabel, customer: u.name ?? "—", customerPhone: prettyPhone(u.phone, c.market.dial), shop: by(s, "name", lang), shopId: s.id, shopPhone: prettyPhone(s.phone, c.market.dial),
      shopPaused: paused.has(s.id) || s.status === "paused", orderCode: o.code ?? "—", total: o.total, text: x.text, photoId: x.photoId, madeLabel: clockLong(offer.madeAt, tz, lang), pickedLabel: o.pickedUpAt ? clockLong(o.pickedUpAt, tz, lang) : null,
      foodSafety: x.reason === "bad_food", resolution: x.resolution, resolvedLabel: x.resolvedAt ? dateTime(x.resolvedAt, tz, lang) : null,
    };
  });
}
export async function resolveComplaint(a: AdminRow, id: string, action: "refund" | "reject", note: string) {
  await db.transaction(async (tx) => {
    const [x] = await tx.select().from(t.complaints).where(eq(t.complaints.id, id)).for("update");
    if (!x) return fail(404, "not_found");
    if (x.status !== "open") return fail(409, "wrong_status");
    if (action === "refund") await refund(tx, x.orderId);
    else {
      const [o] = await tx.select({ offer: t.offers }).from(t.orders).innerJoin(t.offers, eq(t.offers.id, t.orders.offerId)).where(eq(t.orders.id, x.orderId));
      await notify(tx, [x.userId], "complaint_rejected", { titleEn: o!.offer.titleEn, titleAr: o!.offer.titleAr, note }, "/orders");
    }
    await tx.update(t.complaints).set({ status: action === "refund" ? "refunded" : "rejected", resolution: note, resolvedBy: a.id, resolvedAt: new Date() }).where(eq(t.complaints.id, id));
    await audit(a, `complaint.${action}`, x.orderId, note, tx);
  });
}
export async function reopenShopOffers(a: AdminRow, shopId: string) {
  const { shop } = await oneShop(shopId);
  await db.update(t.offers).set({ status: "live" }).where(and(eq(t.offers.shopId, shopId), eq(t.offers.status, "paused")));
  await audit(a, "shop.reopen_offers", shop.nameEn);
  await offersChanged();
}

/* ---------- payouts ---------- */
/** Closes a finished day: one payout for each shop that sold something. Running it twice changes nothing. */
export async function closeDay(day: string) {
  const { market } = await ctx("en");
  const { from, to } = range(day, market.timezone);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7001)`);
    const rows = await tx.select({ shopId: t.orders.shopId, boxes: sql<number>`sum(${t.orders.qty})::int`, food: sql<number>`sum(${t.orders.foodTotal})::int`, commission: sql<number>`sum(${t.orders.commission})::int` }).from(t.orders)
      .where(and(inArray(t.orders.status, EARNING), isNull(t.orders.payoutId), gte(t.orders.paidAt, from), lt(t.orders.paidAt, to))).groupBy(t.orders.shopId);
    for (const r of rows) {
      const waiting = await tx.select().from(t.payoutAdjustments).where(and(eq(t.payoutAdjustments.shopId, r.shopId), isNull(t.payoutAdjustments.payoutId)));
      const adjustment = waiting.reduce((a, x) => a + x.amount, 0);
      const [p] = await tx.insert(t.payouts).values({ ...r, day, adjustment, net: r.food - r.commission + adjustment }).onConflictDoNothing().returning();
      if (!p) continue;
      await tx.update(t.orders).set({ payoutId: p.id }).where(and(eq(t.orders.shopId, r.shopId), inArray(t.orders.status, EARNING), isNull(t.orders.payoutId), gte(t.orders.paidAt, from), lt(t.orders.paidAt, to)));
      if (waiting.length) await tx.update(t.payoutAdjustments).set({ payoutId: p.id }).where(inArray(t.payoutAdjustments.id, waiting.map((x) => x.id)));
    }
  });
}
export async function payouts(lang: Lang, scope: "due" | "today" | "sent"): Promise<PayoutRow[]> {
  const c = await ctx(lang);
  const tz = c.market.timezone;
  if (scope === "today") {
    const day = dayKey(c.now, tz);
    const { from, to } = range(day, tz);
    const rows = await db.select({ s: t.shops, boxes: sql<number>`sum(${t.orders.qty})::int`, food: sql<number>`sum(${t.orders.foodTotal})::int`, commission: sql<number>`sum(${t.orders.commission})::int` }).from(t.orders).innerJoin(t.shops, eq(t.shops.id, t.orders.shopId))
      .where(and(inArray(t.orders.status, EARNING), gte(t.orders.paidAt, from), lt(t.orders.paidAt, to))).groupBy(t.shops.id).orderBy(asc(t.shops.nameEn));
    return rows.map((r) => ({ id: null, shopId: r.s.id, shop: by(r.s, "name", lang), day, dayLabel: shortDate(c.now, tz, lang), boxes: r.boxes, food: r.food, commission: r.commission, adjustment: 0, net: r.food - r.commission, iban: r.s.iban, status: "running", sentLabel: null }));
  }
  const rows = await db.select({ p: t.payouts, s: t.shops, open: sql<number>`(select count(*)::int from ${t.complaints} where ${t.complaints.shopId} = ${t.shops.id} and ${t.complaints.status} = 'open')` }).from(t.payouts).innerJoin(t.shops, eq(t.shops.id, t.payouts.shopId))
    .where(eq(t.payouts.status, scope === "due" ? "pending" : "sent")).orderBy(desc(t.payouts.day), asc(t.shops.nameEn)).limit(500);
  return rows.map(({ p, s, open }) => ({ id: p.id, shopId: s.id, shop: by(s, "name", lang), day: p.day, dayLabel: shortDate(middayOf(p.day, tz), tz, lang), boxes: p.boxes, food: p.food, commission: p.commission, adjustment: p.adjustment, net: p.net, iban: s.iban, status: p.status === "sent" ? "sent" : open ? "open_complaint" : s.ibanOkAt ? "ready" : "check_iban", sentLabel: p.sentAt ? dateTime(p.sentAt, tz, lang) : null }));
}
/** Records that the bank transfers were made. Rows with an open complaint or an unchecked IBAN are left out. */
export async function markPayoutsSent(a: AdminRow, ids: string[]) {
  const ready = (await payouts("en", "due")).filter((p) => p.status === "ready" && ids.includes(p.id!));
  if (!ready.length) return fail(409, "payout_blocked");
  await db.transaction(async (tx) => {
    const done = await tx.update(t.payouts).set({ status: "sent", sentAt: new Date(), sentBy: a.id }).where(and(inArray(t.payouts.id, ready.map((p) => p.id!)), eq(t.payouts.status, "pending"))).returning();
    await audit(a, "payout.sent", `${done.length} payouts`, (done.reduce((n, p) => n + p.net, 0) / 100).toFixed(2), tx);
  });
  return ready.length;
}
export async function payoutsCsv(lang: Lang, scope: "due" | "today" | "sent") {
  const head = lang === "ar" ? ["اليوم", "المحل", "الآيبان", "البوكسات", "المبيعات", "العمولة", "تعديل", "للمحل", "الحالة"] : ["Day", "Shop", "IBAN", "Boxes", "Food sold", "Commission", "Adjustment", "To shop", "Status"];
  const f = (n: number) => (n / 100).toFixed(2);
  return csv([head, ...(await payouts(lang, scope)).map((p) => [p.day, p.shop, p.iban, p.boxes, f(p.food), f(p.commission), f(p.adjustment), f(p.net), p.status])]);
}

/* ---------- customers ---------- */
export async function customers(lang: Lang, q: string, page: number): Promise<{ rows: AdminCustomerRow[]; more: boolean }> {
  const { market } = await ctx(lang);
  const paid = inArray(t.orders.status, EARNING);
  const rows = await db.select({ u: t.users, orders: sql<number>`(count(${t.orders.id}) filter (where ${paid}))::int`, spent: sql<number>`(coalesce(sum(${t.orders.total}) filter (where ${paid}), 0))::int`, shop: sql<boolean>`exists(select 1 from ${t.shops} where ${t.shops.ownerId} = ${t.users.id})` }).from(t.users).leftJoin(t.orders, eq(t.orders.userId, t.users.id))
    .where(q ? or(ilike(t.users.name, like(q)), ilike(t.users.phone, like(q.replace(/\s/g, "")))) : undefined).groupBy(t.users.id).orderBy(desc(t.users.createdAt)).limit(51).offset(page * 50);
  return { more: rows.length > 50, rows: rows.slice(0, 50).map(({ u, orders, spent, shop }) => ({ id: u.id, name: u.name, phone: prettyPhone(u.phone, market.dial), orders, spent, blocked: u.blocked, joinedLabel: shortDate(u.createdAt, market.timezone, lang), isShop: shop })) };
}
export async function blockCustomer(a: AdminRow, id: string, blocked: boolean) {
  const [u] = await db.update(t.users).set({ blocked }).where(eq(t.users.id, id)).returning();
  if (!u) return fail(404, "not_found");
  if (blocked) await db.delete(t.sessions).where(eq(t.sessions.userId, id));
  await audit(a, blocked ? "customer.block" : "customer.unblock", u.name ?? "", u.phone);
}

/* ---------- super admin ---------- */
export async function otpSettings(): Promise<OtpSettings> {
  const { apiKeySealed, ...rest } = await getSetting("otp");
  return { ...rest, apiKeySet: !!apiKeySealed && open(apiKeySealed) !== null };
}
export async function saveOtp(a: AdminRow, p: Omit<OtpConfig, "apiKeySealed" | "apiKeyHint"> & { apiKey?: string }) {
  const { apiKey, ...rest } = p;
  const old = await getSetting("otp");
  await saveSetting("otp", { ...rest, apiKeySealed: apiKey ? seal(apiKey) : old.apiKeySealed, apiKeyHint: apiKey ? `••••${apiKey.length > 8 ? apiKey.slice(-4) : ""}` : old.apiKeyHint });
  await audit(a, "settings.whatsapp", "WhatsApp OTP", apiKey ? "API key changed" : "");
}
export async function testOtp(a: AdminRow, phoneIn: string, lang: Lang) {
  const phone = toE164(phoneIn, await getSetting("market"));
  const r = await sendOtp(phone, digits(6), lang);
  await audit(a, "settings.whatsapp_test", phone, r.ok ? "sent" : r.detail.slice(0, 200));
  return r;
}
export async function otpLog(lang: Lang): Promise<OtpLogRow[]> {
  const { market } = await ctx(lang);
  return (await db.select().from(t.otpLog).orderBy(desc(t.otpLog.createdAt)).limit(50)).map((r) => ({ id: r.id, phone: r.phoneMasked, status: r.ok ? "sent" : "failed", detail: r.detail, ms: r.ms, timeLabel: dateTime(r.createdAt, market.timezone, lang) }));
}

export type AreaInput = { nameEn: string; nameAr: string; cityEn: string; cityAr: string; lat: number; lng: number; active: boolean };
export const allAreas = () => db.select().from(t.areas).orderBy(asc(t.areas.cityEn), asc(t.areas.nameEn));
export async function saveArea(a: AdminRow, id: string | null, v: AreaInput) {
  if (id) await db.update(t.areas).set(v).where(eq(t.areas.id, id));
  else await db.insert(t.areas).values(v);
  await dropCache("areas");
  await audit(a, id ? "area.edit" : "area.add", v.nameEn);
}
export async function removeArea(a: AdminRow, id: string) {
  const [used] = await db.select({ n: count() }).from(t.shops).where(eq(t.shops.areaId, id));
  if (used!.n) return fail(409, "area_in_use");
  const [x] = await db.delete(t.areas).where(eq(t.areas.id, id)).returning();
  await dropCache("areas");
  await audit(a, "area.remove", x?.nameEn);
}

export async function adminUsers(lang: Lang): Promise<AdminUserRow[]> {
  const { market } = await ctx(lang);
  return (await db.select().from(t.admins).orderBy(desc(t.admins.role), asc(t.admins.createdAt))).map((a) => ({ id: a.id, name: a.name, email: a.email, role: a.role, permissions: a.permissions as Permission[], active: a.active, lastLoginLabel: a.lastLoginAt ? dateTime(a.lastLoginAt, market.timezone, lang) : null }));
}
export async function addAdmin(a: AdminRow, v: { name: string; email: string; password: string; role: AdminRole; permissions: Permission[] }) {
  const done = await db.insert(t.admins).values({ name: v.name, email: v.email.toLowerCase(), role: v.role, permissions: v.permissions, passwordHash: await hashPassword(v.password), mustChangePassword: true }).onConflictDoNothing().returning();
  if (!done.length) return fail(409, "email_taken");
  await audit(a, "admin.add", v.email, v.role);
}
export async function changeAdmin(a: AdminRow, id: string, v: { name?: string; role?: AdminRole; permissions?: Permission[]; active?: boolean; password?: string }) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7002)`);
    const { password, ...rest } = v;
    const set: Partial<typeof t.admins.$inferInsert> = { ...rest };
    if (password) Object.assign(set, { passwordHash: await hashPassword(password), mustChangePassword: true });
    if (Object.keys(set).length) {
      const [x] = await tx.update(t.admins).set(set).where(eq(t.admins.id, id)).returning();
      if (!x) return fail(404, "not_found");
      const [supers] = await tx.select({ n: count() }).from(t.admins).where(and(eq(t.admins.role, "super_admin"), eq(t.admins.active, true)));
      if (!supers!.n) return fail(409, "last_super");
      if (v.active === false || password) await tx.delete(t.sessions).where(eq(t.sessions.adminId, id));
      await audit(a, "admin.edit", x.email, Object.keys(v).join(", "), tx);
    }
  });
}
export async function auditRows(lang: Lang, page: number): Promise<{ rows: AuditRow[]; more: boolean }> {
  const { market } = await ctx(lang);
  const rows = await db.select().from(t.auditLog).orderBy(desc(t.auditLog.createdAt)).limit(51).offset(page * 50);
  return { more: rows.length > 50, rows: rows.slice(0, 50).map((r) => ({ id: r.id, admin: r.adminName, action: r.action, target: r.target, detail: r.detail, timeLabel: dateTime(r.createdAt, market.timezone, lang) })) };
}
