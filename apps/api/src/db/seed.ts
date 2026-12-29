import { count, eq, inArray } from "drizzle-orm";
import { redis } from "../lib/redis";
import { DEFAULTS, saveSetting } from "../lib/settings";
import { addDays, atLocal, dayKey } from "../lib/time";
import { closeDay } from "../services/admin";
import { notify } from "../services/notify";
import { ensureSuperAdmin } from "./bootstrap";
import { AREAS, CUSTOMERS, DEMO_CR, keepDemoOffers, sampleOffer, SHOPS, type Sale } from "./demo";
import { db, pool, t } from "./index";

/** Fills an empty database with realistic sample data. Never touches a database that already has shops. */
export async function seed() {
  await ensureSuperAdmin();
  const [n] = await db.select({ n: count() }).from(t.shops);
  if (n!.n) return console.log("There are shops already, so no sample data was added.");
  const tz = DEFAULTS.market.timezone;
  const now = new Date();
  const today = dayKey(now, tz);
  let seedN = 42;
  const rnd = () => ((seedN = (seedN * 16_807) % 2_147_483_647) - 1) / 2_147_483_646;
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);

  await saveSetting("general", { ...DEFAULTS.general, supportPhone: "+966500000000", supportWhatsapp: "+966500000000" });
  const areas = await db.insert(t.areas).values(AREAS.map(({ key: _k, ...a }) => ({ ...a, cityEn: "Riyadh", cityAr: "الرياض" }))).returning();
  const areaId = (key: string) => areas[AREAS.findIndex((a) => a.key === key)]!.id;
  const people = await db.insert(t.users).values(CUSTOMERS.map(([name, phone]) => ({ name, phone, areaId: areaId("olaya"), createdAt: ago(30 * 1440) }))).returning();
  const sara = people[0]!;
  const owners = await db.insert(t.users).values(SHOPS.map((s) => ({ name: s.owner, phone: s.phone, areaId: areaId(s.area), createdAt: ago(45 * 1440) }))).returning();

  const shops = await db.insert(t.shops).values(SHOPS.map((s, i) => {
    const live = s.state === "approved";
    const created = live ? ago(40 * 1440) : ago(i * 60);
    return {
      ownerId: owners[i]!.id, nameEn: s.en, nameAr: s.ar, kind: s.kind, areaId: areaId(s.area), addressEn: s.addrEn, addressAr: s.addrAr, lat: s.lat, lng: s.lng, phone: s.phone,
      crNumber: `${DEMO_CR}${s.key}`, licenceNumber: `SAMPLE-${1000 + i}`, iban: `SA00SAMPLE000000000000${String(i + 1).padStart(2, "0")}`, kitchenAllergens: s.kitchen, status: s.state,
      licenceOkAt: s.checked ? new Date(created.getTime() + 3_600_000) : null, ibanOkAt: s.checked ? new Date(created.getTime() + 3_600_000) : null, visitAt: live ? null : atLocal(addDays(today, 1), "11:00", tz), visitDoneAt: live ? ago(39 * 1440) : null, approvedAt: live ? ago(38 * 1440) : null, createdAt: created,
    };
  })).returning();
  await db.insert(t.shopItems).values(SHOPS.flatMap((s, i) => s.items.map((x) => ({ shopId: shops[i]!.id, titleEn: x.en, titleAr: x.ar, contentsEn: x.cEn, contentsAr: x.cAr, icon: x.icon, category: x.cat, veg: x.veg, usualPrice: x.usual, allergens: x.al }))));
  await db.insert(t.shopStaff).values({ shopId: shops[0]!.id, phone: "+966500000011", name: "Bilal" });

  // Two weeks of trading.
  const texts: [string, number][] = [["The fatayer were really fresh. I came at 9 and did not have to wait.", 5], ["Generous portions. Parking is a little hard.", 4], ["كل شيء طازج والتعامل لطيف.", 5], ["Great price for this much food.", 5], ["جيد، لكن العلبة كانت صغيرة قليلًا.", 4], ["Quick pickup, friendly staff.", 5]];
  const active = SHOPS.map((s, i) => ({ s, row: shops[i]! })).filter((x) => x.s.state === "approved");
  for (let d = 14; d >= 1; d--)
    for (const { s, row } of active) {
      if (rnd() < 0.08) continue;
      const item = s.items[Math.floor(rnd() * s.items.length)]!;
      const target = Math.round(s.qty * (0.6 + rnd() * 0.4));
      const sales: Sale[] = [];
      for (let left = target; left > 0; ) {
        const r = rnd();
        const step = r < 0.16 ? 0 : r < 0.44 ? 1 : r < 0.82 ? 2 : 3;
        const qty = Math.min(left, rnd() < 0.75 ? 1 : 2);
        sales.push({ step, qty, userId: people[1 + Math.floor(rnd() * (people.length - 1))]!.id, done: true });
        left -= qty;
      }
      const mine = s.key === "diwan" && d === 2 ? 1 : s.key === "citybread" && d === 5 ? 1 : s.key === "crystal" && d === 7 ? 1 : s.key === "qamh" && [4, 9, 11].includes(d) ? 1 : 0;
      if (mine && sales[0]) sales[0].userId = sara.id;
      await db.transaction(async (tx) => {
        const { orders } = await sampleOffer(tx, row.id, item, { startsAt: atLocal(addDays(today, -d), "19:00", tz), qty: s.qty, sales, over: true });
        for (const o of orders) if (o.userId !== sara.id && rnd() < 0.35) {
          const [text, stars] = texts[Math.floor(rnd() * texts.length)]!;
          await tx.insert(t.reviews).values({ orderId: o.id, shopId: row.id, userId: o.userId, stars, tags: ["fresh"], text: rnd() < 0.5 ? text : "", createdAt: new Date(o.pickedUpAt!.getTime() + 3_600_000) });
        }
      });
    }
  for (let d = 14; d >= 1; d--) await closeDay(addDays(today, -d));
  const older = (await db.select().from(t.payouts)).filter((p) => p.day < addDays(today, -1));
  if (older.length) await db.update(t.payouts).set({ status: "sent", sentAt: ago(600) }).where(inArray(t.payouts.id, older.map((p) => p.id)));

  await keepDemoOffers();

  // Three complaints waiting for the team.
  const recent = await db.select({ o: t.orders, key: t.shops.crNumber }).from(t.orders).innerJoin(t.shops, eq(t.shops.id, t.orders.shopId)).where(eq(t.orders.status, "picked_up"));
  const last = (key: string) => recent.filter((r) => r.key === `${DEMO_CR}${key}` && r.o.userId !== sara.id).sort((a, b) => +b.o.paidAt! - +a.o.paidAt!)[0]!.o;
  const say = async (key: string, reason: "closed" | "bad_food" | "wrong_item", text: string, min: number) => {
    const o = last(key);
    await db.insert(t.complaints).values({ orderId: o.id, shopId: o.shopId, userId: o.userId, reason, text, createdAt: ago(min) });
  };
  await say("citybread", "closed", "I came at 9 and the door was locked.", 20 * 60);
  await say("sahra", "bad_food", "The kofta smelled sour.", 12);
  await say("diwan", "wrong_item", "I paid for chicken kabsa and got plain rice.", 5);
  await db.update(t.offers).set({ status: "paused" }).where(eq(t.offers.shopId, shops[5]!.id));

  for (const k of [0, 1, 2]) await db.insert(t.savedShops).values({ userId: sara.id, shopId: shops[k]!.id });
  const kabsa = SHOPS[2]!.items[0]!;
  await notify(db, [sara.id], "saved_offer", { titleEn: "Tamees and foul", titleAr: "تميس وفول", shopEn: "Umm Khalid Kitchen", shopAr: "مطبخ أم خالد", price: 3000 });
  await notify(db, [sara.id], "price", { titleEn: kabsa.en, titleAr: kabsa.ar, shopEn: "Diwan Kitchen", shopAr: "مطبخ الديوان", price: 4200, left: 4 });
  await redis.del("cache:areas", "cache:live-offers");
  console.log(`Sample data added.\n  Customer:   ${CUSTOMERS[0][1]} (Sara)\n  Shop owner: ${SHOPS[0]!.phone} (Qamh Bakery)\n  Shop staff: +966500000011`);
}
if (process.argv[1]?.includes("seed")) {
  await seed();
  await pool.end();
  redis.disconnect();
}
