import type { Allergen, AreaView, Category, HomeView, Lang, Market, OfferCard, OfferDetail, PricingSettings, ShopPublic } from "@daraj/shared";
import { and, asc, avg, count, desc, eq, gt, inArray, max, sql } from "drizzle-orm";
import { db, t } from "../db";
import { fail } from "../lib/errors";
import { nextDrop, priceAt, stateOf, stepAt, stepStart } from "../lib/pricing";
import { cached, dropCache } from "../lib/redis";
import { getSetting } from "../lib/settings";
import { clock, clockLong, hhmmLabel, kmLabel, metres } from "../lib/time";
import { unreadCount } from "./notify";

export type OfferRow = typeof t.offers.$inferSelect;
export type ShopRow = typeof t.shops.$inferSelect;
export type AreaRow = typeof t.areas.$inferSelect;
export type UserRow = typeof t.users.$inferSelect;
export type Joined = { offer: OfferRow; shop: ShopRow; area: AreaRow };
export type Ctx = { lang: Lang; market: Market; pricing: PricingSettings; now: Date };

export const ctx = async (lang: Lang): Promise<Ctx> => ({ lang, market: await getSetting("market"), pricing: await getSetting("pricing"), now: new Date() });
export const by = <K extends string>(row: Record<`${K}En` | `${K}Ar`, string>, key: K, lang: Lang) => (lang === "ar" ? row[`${key}Ar`] || row[`${key}En`] : row[`${key}En`] || row[`${key}Ar`]);
export const fileUrl = (id: string | null) => (id ? `/files/${id}` : null);

const DATES = ["createdAt", "startsAt", "pickupEnd", "madeAt", "eatBefore", "endedAt", "soldOutAt", "announcedAt"] as const;
const revive = (o: OfferRow): OfferRow => {
  const c = { ...o } as Record<string, unknown>;
  for (const k of DATES) if (c[k]) c[k] = new Date(c[k] as string);
  return c as OfferRow;
};

const joined = () => db.select({ offer: t.offers, shop: t.shops, area: t.areas }).from(t.offers).innerJoin(t.shops, eq(t.shops.id, t.offers.shopId)).innerJoin(t.areas, eq(t.areas.id, t.shops.areaId));

/** Everything on sale now. This is the busiest read in the app, so it is shared by everyone for a few seconds. */
const LIVE = "live-offers";
export const liveOffers = async (): Promise<Joined[]> =>
  (await cached(LIVE, 4, () => joined().where(and(eq(t.offers.status, "live"), gt(t.offers.pickupEnd, new Date()), eq(t.shops.status, "approved"), eq(t.shops.isOpen, true))).orderBy(asc(t.offers.startsAt)).limit(2_000)))
    .map((r) => ({ ...r, offer: revive(r.offer) }));
export const offersChanged = () => dropCache(LIVE);

export type Point = { lat: number; lng: number } | null;
export function card(j: Joined, c: Ctx, from: Point): OfferCard {
  const { offer: o, shop: s } = j;
  const tz = c.market.timezone;
  const state = stateOf(o, c.now, c.pricing.lastBuyMinutes);
  const cur = stepAt(o, c.now);
  const next = nextDrop(o, c.now);
  const d = from ? metres(from, s) : null;
  return {
    id: o.id, title: by(o, "title", c.lang), icon: o.icon, photoUrl: null, category: o.category, veg: o.veg,
    shop: { id: s.id, name: by(s, "name", c.lang), area: by(j.area, "name", c.lang), lat: s.lat, lng: s.lng },
    distanceM: d, distanceLabel: d === null ? null : kmLabel(d, c.lang),
    usualPrice: o.usualPrice, price: priceAt(o, c.now),
    steps: o.prices.map((price, i) => ({ price, label: clock(stepStart(o, i), tz), state: i < cur ? "past" : i === cur ? "now" : "next" })),
    next: next && state === "live" ? { price: next.price, label: clock(next.at, tz), inSec: Math.max(0, Math.round((next.at.getTime() - c.now.getTime()) / 1000)), last: next.last } : null,
    left: o.qtyLeft, state,
  };
}

export async function pointOf(user: UserRow | null): Promise<{ point: Point; area: AreaRow | null }> {
  const area = user?.areaId ? (await db.select().from(t.areas).where(eq(t.areas.id, user.areaId)))[0] ?? null : null;
  return { point: user?.lat != null && user.lng != null ? { lat: user.lat, lng: user.lng } : area ? { lat: area.lat, lng: area.lng } : null, area };
}

const forSale = (c: OfferCard) => c.state === "live";
const nearest = (a: OfferCard, b: OfferCard) => (a.distanceM ?? 0) - (b.distanceM ?? 0);

export async function home(user: UserRow, lang: Lang): Promise<HomeView> {
  const c = await ctx(lang);
  const { point, area } = await pointOf(user);
  const [live, unread, start] = await Promise.all([liveOffers(), unreadCount(user.id), db.select().from(t.startAlerts).where(eq(t.startAlerts.userId, user.id))]);
  const near = live.map((j) => card(j, c, point)).filter((o) => forSale(o) && (o.distanceM === null || o.distanceM <= user.radiusM)).sort(nearest);
  const featured = near.filter((o) => o.next).sort((a, b) => a.next!.inSec - b.next!.inSec || nearest(a, b))[0] ?? null;
  return {
    area: { id: area?.id ?? null, name: area ? by(area, "name", lang) : "", city: area ? by(area, "city", lang) : "" },
    radiusM: user.radiusM, unread, featured, offers: near, startAlertOn: start.length > 0,
  };
}

export type Search = { q?: string; veg?: boolean; categories?: Category[]; minPrice?: number; maxPrice?: number; pickupBefore?: string; pickupAfter?: string; avoid?: Allergen[]; sort: "near" | "price" | "drop"; radiusM?: number };
const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u064B-\u0652\u0300-\u036f]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");

export async function search(user: UserRow, f: Search, lang: Lang) {
  const c = await ctx(lang);
  const { point } = await pointOf(user);
  const q = f.q ? plain(f.q.trim()) : "";
  const hhmm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: c.market.timezone, hour: "2-digit", minute: "2-digit" }).format(d);
  const rows = (await liveOffers()).filter(({ offer: o, shop: s }) => {
    if (q && ![o.titleEn, o.titleAr, o.contentsEn, o.contentsAr, s.nameEn, s.nameAr].some((x) => plain(x).includes(q))) return false;
    if (f.veg !== undefined && o.veg !== f.veg) return false;
    if (f.categories?.length && !f.categories.includes(o.category)) return false;
    if (f.avoid?.some((a) => o.allergens.includes(a) || s.kitchenAllergens.includes(a))) return false;
    if (f.pickupBefore && hhmm(o.startsAt) >= f.pickupBefore) return false;
    if (f.pickupAfter && hhmm(o.pickupEnd) <= f.pickupAfter) return false;
    return true;
  });
  return rows.map((j) => card(j, c, point))
    .filter((o) => forSale(o) && (o.distanceM === null || o.distanceM <= (f.radiusM ?? user.radiusM)) && o.price >= (f.minPrice ?? 0) && o.price <= (f.maxPrice ?? Infinity))
    .sort((a, b) => (f.sort === "price" ? a.price - b.price : f.sort === "drop" ? (a.next?.inSec ?? 1e9) - (b.next?.inSec ?? 1e9) : 0) || nearest(a, b))
    .slice(0, 100);
}

export async function getOffer(id: string): Promise<Joined> {
  const [row] = await joined().where(eq(t.offers.id, id));
  return row ?? fail(404, "not_found");
}

export async function offerDetail(user: UserRow, id: string, lang: Lang): Promise<OfferDetail> {
  const c = await ctx(lang);
  const j = await getOffer(id);
  const { point } = await pointOf(user);
  const [[saved], [alert], [last]] = await Promise.all([
    db.select().from(t.savedShops).where(and(eq(t.savedShops.userId, user.id), eq(t.savedShops.shopId, j.shop.id))),
    db.select().from(t.priceAlerts).where(and(eq(t.priceAlerts.userId, user.id), eq(t.priceAlerts.offerId, id))),
    db.select({ at: t.orders.paidAt, price: t.orders.unitPrice }).from(t.orders).where(and(eq(t.orders.offerId, id), inArray(t.orders.status, ["paid", "picked_up", "no_show"]))).orderBy(desc(t.orders.paidAt)).limit(1),
  ]);
  const o = j.offer;
  const tz = c.market.timezone;
  const view = card(j, c, point);
  const off = j.shop.status !== "approved" || !j.shop.isOpen;
  return {
    ...view, state: off && view.state === "live" ? "paused" : view.state,
    contents: by(o, "contents", lang), madeLabel: clockLong(o.madeAt, tz, lang), eatBeforeLabel: clockLong(o.eatBefore, tz, lang), pickupEndLabel: clockLong(o.pickupEnd, tz, lang),
    allergens: o.allergens as Allergen[], kitchenAllergens: j.shop.kitchenAllergens.filter((a) => !o.allergens.includes(a)) as Allergen[],
    saved: !!saved, alert: alert && !alert.sentAt ? { id: alert.id, kind: alert.kind, price: alert.price } : null,
    soldOutLabel: last?.at ? clock(last.at, tz) : null, lastSoldPrice: last?.price ?? null,
  };
}

export async function similar(user: UserRow, id: string, lang: Lang) {
  const c = await ctx(lang);
  const { point } = await pointOf(user);
  const me = await getOffer(id);
  return (await liveOffers()).filter((j) => j.offer.id !== id).map((j) => card(j, c, point ?? me.shop)).filter(forSale)
    .sort((a, b) => Number(b.category === me.offer.category) - Number(a.category === me.offer.category) || nearest(a, b)).slice(0, 3);
}

export async function setAlert(user: UserRow, offerId: string, kind: "price" | "last_one") {
  const c = await ctx(user.lang);
  const { offer } = await getOffer(offerId);
  if (stateOf(offer, c.now, c.pricing.lastBuyMinutes) !== "live") return fail(409, "offer_closed");
  const price = kind === "price" ? nextDrop(offer, c.now)?.price ?? null : null;
  if (kind === "price" && price === null) return fail(409, "wrong_status");
  await db.insert(t.priceAlerts).values({ userId: user.id, offerId, kind, price }).onConflictDoUpdate({ target: [t.priceAlerts.userId, t.priceAlerts.offerId], set: { kind, price, sentAt: null, createdAt: new Date() } });
}

export async function areas(lang: Lang, q = ""): Promise<AreaView[]> {
  const rows = await cached("areas", 30, () =>
    db.select({ area: t.areas, shops: sql<number>`count(${t.shops.id}) filter (where ${t.shops.status} = 'approved')::int` }).from(t.areas).leftJoin(t.shops, eq(t.shops.areaId, t.areas.id)).where(eq(t.areas.active, true)).groupBy(t.areas.id).orderBy(asc(t.areas.nameEn)));
  const s = plain(q.trim());
  return rows.filter((r) => !s || [r.area.nameEn, r.area.nameAr, r.area.cityEn, r.area.cityAr].some((x) => plain(x).includes(s)))
    .map((r) => ({ id: r.area.id, name: by(r.area, "name", lang), city: by(r.area, "city", lang), lat: r.area.lat, lng: r.area.lng, shops: r.shops }));
}

export async function ratingOf(shopId: string) {
  return cached(`rating:${shopId}`, 60, async () => {
    const [r] = await db.select({ a: avg(t.reviews.stars), n: count() }).from(t.reviews).where(eq(t.reviews.shopId, shopId));
    return { rating: r?.a ? Math.round(Number(r.a) * 10) / 10 : null, ratingCount: r?.n ?? 0 };
  });
}

export async function shopPage(user: UserRow, id: string, lang: Lang): Promise<ShopPublic> {
  const c = await ctx(lang);
  const [row] = await db.select({ shop: t.shops, area: t.areas }).from(t.shops).innerJoin(t.areas, eq(t.areas.id, t.shops.areaId)).where(eq(t.shops.id, id));
  if (!row || !["approved", "paused"].includes(row.shop.status)) return fail(404, "not_found");
  const { shop: s, area } = row;
  const { point } = await pointOf(user);
  const [rating, live, reviews, [saved], [last]] = await Promise.all([
    ratingOf(id), liveOffers(),
    db.select({ r: t.reviews, name: t.users.name }).from(t.reviews).innerJoin(t.users, eq(t.users.id, t.reviews.userId)).where(and(eq(t.reviews.shopId, id), sql`${t.reviews.text} <> ''`)).orderBy(desc(t.reviews.createdAt)).limit(10),
    db.select().from(t.savedShops).where(and(eq(t.savedShops.userId, user.id), eq(t.savedShops.shopId, id))),
    db.select({ at: max(t.offers.startsAt) }).from(t.offers).where(eq(t.offers.shopId, id)),
  ]);
  return {
    id, name: by(s, "name", lang), kind: s.kind, area: by(area, "name", lang), address: by(s, "address", lang), phone: s.phone, lat: s.lat, lng: s.lng, photoUrl: fileUrl(s.photoId),
    isOpen: s.isOpen && s.status === "approved", closesLabel: hhmmLabel(s.closeTime, lang), ...rating, usualOfferTime: last?.at ? clock(last.at, c.market.timezone) : null,
    distanceLabel: point ? kmLabel(metres(point, s), lang) : null, saved: !!saved,
    offers: live.filter((j) => j.shop.id === id).map((j) => card(j, c, point)).filter(forSale),
    reviews: reviews.map(({ r, name }) => ({ id: r.id, name: (name ?? "").split(" ")[0] || "—", stars: r.stars, text: r.text })),
  };
}
