import type { Lang, Me } from "@daraj/shared";
import { and, count, desc, eq } from "drizzle-orm";
import { db, t } from "../db";
import { fail } from "../lib/errors";
import { prettyPhone } from "../lib/phone";
import { getSetting } from "../lib/settings";
import { by, card, ctx, liveOffers, pointOf, type UserRow } from "./offers";
import { savings } from "./orders";
import { kmLabel, metres } from "../lib/time";

/** The shop this person works for: as owner, or as staff who may only check codes. */
export async function shopOf(user: UserRow) {
  const [own] = await db.select().from(t.shops).where(eq(t.shops.ownerId, user.id));
  if (own) return { shop: own, isOwner: true };
  const [staff] = await db.select({ shop: t.shops }).from(t.shopStaff).innerJoin(t.shops, eq(t.shops.id, t.shopStaff.shopId)).where(eq(t.shopStaff.phone, user.phone));
  return staff ? { shop: staff.shop, isOwner: false } : null;
}

export async function me(user: UserRow, lang: Lang): Promise<Me> {
  const [market, { area }, s, shop, [saved]] = await Promise.all([
    getSetting("market"), pointOf(user), savings(user.id), shopOf(user),
    db.select({ n: count() }).from(t.savedShops).where(eq(t.savedShops.userId, user.id)),
  ]);
  return {
    id: user.id, name: user.name, phone: prettyPhone(user.phone, market.dial), lang: user.lang, radiusM: user.radiusM,
    area: area && { id: area.id, name: by(area, "name", lang), city: by(area, "city", lang) }, ...s, savedShopCount: saved!.n,
    alerts: { priceReached: user.alertPrice, savedShops: user.alertSaved, pickupEnding: user.alertPickup, nearby: user.alertNearby, promos: user.alertPromos, quietNight: user.quietNight },
    shop: shop && { id: shop.shop.id, name: by(shop.shop, "name", lang), status: shop.shop.status, isOwner: shop.isOwner },
  };
}

type Patch = { name?: string; lang?: Lang; areaId?: string; lat?: number | null; lng?: number | null; radiusM?: number; alerts?: Partial<Me["alerts"]> };
export async function updateMe(user: UserRow, p: Patch) {
  const set: Partial<typeof t.users.$inferInsert> = {};
  if (p.name !== undefined) set.name = p.name;
  if (p.lang) set.lang = p.lang;
  if (p.radiusM) set.radiusM = p.radiusM;
  if (p.areaId) {
    const [a] = await db.select().from(t.areas).where(and(eq(t.areas.id, p.areaId), eq(t.areas.active, true)));
    if (!a) return fail(400, "bad_request");
    Object.assign(set, { areaId: a.id, lat: null, lng: null });
  }
  if (p.lat != null && p.lng != null) {
    // A shared location also picks the nearest named area, for the header.
    const all = await db.select().from(t.areas).where(eq(t.areas.active, true));
    const near = all.sort((a, b) => metres(a, p as { lat: number; lng: number }) - metres(b, p as { lat: number; lng: number }))[0];
    Object.assign(set, { lat: p.lat, lng: p.lng, areaId: near?.id ?? null });
  }
  if (p.alerts) {
    const map = { priceReached: "alertPrice", savedShops: "alertSaved", pickupEnding: "alertPickup", nearby: "alertNearby", promos: "alertPromos", quietNight: "quietNight" } as const;
    for (const [k, v] of Object.entries(p.alerts)) if (v !== undefined) set[map[k as keyof typeof map]] = v;
  }
  if (Object.keys(set).length) await db.update(t.users).set(set).where(eq(t.users.id, user.id));
  return (await db.select().from(t.users).where(eq(t.users.id, user.id)))[0]!;
}

export async function saveShop(user: UserRow, shopId: string, on: boolean) {
  if (!on) await db.delete(t.savedShops).where(and(eq(t.savedShops.userId, user.id), eq(t.savedShops.shopId, shopId)));
  else {
    const [s] = await db.select({ id: t.shops.id }).from(t.shops).where(eq(t.shops.id, shopId));
    if (!s) return fail(404, "not_found");
    await db.insert(t.savedShops).values({ userId: user.id, shopId }).onConflictDoNothing();
  }
}
export async function savedShops(user: UserRow, lang: Lang) {
  const c = await ctx(lang);
  const { point } = await pointOf(user);
  const [rows, live] = await Promise.all([
    db.select({ shop: t.shops, area: t.areas }).from(t.savedShops).innerJoin(t.shops, eq(t.shops.id, t.savedShops.shopId)).innerJoin(t.areas, eq(t.areas.id, t.shops.areaId)).where(eq(t.savedShops.userId, user.id)).orderBy(desc(t.savedShops.createdAt)),
    liveOffers(),
  ]);
  return rows.map(({ shop: s, area }) => ({
    id: s.id, name: by(s, "name", lang), area: by(area, "name", lang), kind: s.kind, distanceLabel: point ? kmLabel(metres(point, s), lang) : null,
    offer: live.filter((j) => j.shop.id === s.id).map((j) => card(j, c, point)).find((o) => o.state === "live") ?? null,
  }));
}
export async function setStartAlert(user: UserRow, on: boolean) {
  if (on) await db.insert(t.startAlerts).values({ userId: user.id }).onConflictDoNothing();
  else await db.delete(t.startAlerts).where(eq(t.startAlerts.userId, user.id));
}
