import type { Allergen, Category, FoodIcon, ShopKind } from "@daraj/shared";
import { and, eq, gt, inArray, like, ne, sql } from "drizzle-orm";
import { digits } from "../lib/crypto";
import { buildSteps, commissionOf } from "../lib/pricing";
import { offersChanged } from "../services/offers";
import { db, t, type Tx } from "./index";

/** Sample data. The shops, people, prices, licence numbers and IBANs are made up. */
export const DEMO_CR = "SAMPLE-";
type Item = { en: string; ar: string; cEn: string; cAr: string; icon: FoodIcon; cat: Category; veg: boolean; al: Allergen[]; usual: number; first: number; last: number };
export type DemoShop = { key: string; en: string; ar: string; kind: ShopKind; area: string; addrEn: string; addrAr: string; lat: number; lng: number; phone: string; owner: string; ownerAr: string; state: "approved" | "pending"; checked: boolean; qty: number; offset: number; kitchen: Allergen[]; items: Item[] };

export const AREAS = [
  { key: "sadd", nameEn: "Al Sadd", nameAr: "السد", lat: 25.2850, lng: 51.4990 },
  { key: "mahmoud", nameEn: "Bin Mahmoud", nameAr: "بن محمود", lat: 25.2795, lng: 51.5130 },
  { key: "waab", nameEn: "Al Waab", nameAr: "الوعب", lat: 25.2620, lng: 51.4680 },
  { key: "lusail", nameEn: "Lusail", nameAr: "لوسيل", lat: 25.4200, lng: 51.5050 },
];
const it = (en: string, ar: string, cEn: string, cAr: string, icon: FoodIcon, cat: Category, veg: boolean, al: Allergen[], usual: number, first: number, last: number): Item => ({ en, ar, cEn, cAr, icon, cat, veg, al, usual: usual * 100, first: first * 100, last: last * 100 });

export const SHOPS: DemoShop[] = [
  { key: "qamh", en: "Qamh Bakery", ar: "مخبز قمح", kind: "bakery", area: "sadd", addrEn: "Opposite the Al Sadd bus stop, ground floor", addrAr: "مقابل موقف حافلات السد، الدور الأرضي", lat: 25.2896, lng: 51.5019, phone: "+97450000001", owner: "Huda", ownerAr: "هدى", state: "approved", checked: true, qty: 10, offset: 70, kitchen: ["nuts"],
    items: [
      it("Bakery box", "بوكس المخبوزات", "4 cheese fatayer, 4 spinach fatayer, 2 coconut buns", "4 فطاير جبن، 4 فطاير سبانخ، 2 خبز جوز الهند", "fatayer", "bakery", true, ["wheat", "milk"], 48, 32, 20),
      it("Bread set", "طقم خبز", "1 toast loaf, 6 samoli, 4 burger buns", "رغيف توست، 6 صامولي، 4 خبز برجر", "bread", "bakery", true, ["wheat"], 30, 20, 12),
      it("Cake", "كيك", "2 slices of carrot cake, 2 slices of date cake", "شريحتان كيك جزر، شريحتان كيك تمر", "cake", "cake", true, ["wheat", "milk", "eggs", "nuts"], 56, 38, 24),
    ] },
  { key: "ummkhalid", en: "Umm Khalid Kitchen", ar: "مطبخ أم خالد", kind: "home_kitchen", area: "sadd", addrEn: "Behind the Al Sadd post office, shop 4", addrAr: "خلف بريد السد، محل رقم 4", lat: 25.2784, lng: 51.4939, phone: "+97450000002", owner: "Maryam", ownerAr: "مريم", state: "approved", checked: true, qty: 14, offset: 62, kitchen: [],
    items: [it("Paratha and daal", "براتا ودال", "4 parathas, large daal with tomato", "4 براتا، دال كبير بالطماطم", "tamees", "meals", true, ["wheat"], 40, 30, 20), it("Harees bowl", "هريس", "Harees for 2 with fried onion", "هريس لشخصين مع البصل المحمّر", "kabsa", "meals", true, ["wheat", "milk"], 44, 32, 22)] },
  { key: "diwan", en: "Diwan Kitchen", ar: "مطبخ الديوان", kind: "restaurant", area: "sadd", addrEn: "Al Sadd Street, next to the pharmacy", addrAr: "شارع السد، بجوار الصيدلية", lat: 25.2943, lng: 51.4931, phone: "+97450000003", owner: "Abdullah", ownerAr: "عبدالله", state: "approved", checked: true, qty: 12, offset: 40, kitchen: ["nuts", "milk"],
    items: [it("Chicken majboos for 2", "مجبوس دجاج لشخصين", "Half a chicken, majboos rice, tomato salsa, salad", "نصف دجاجة، رز مجبوس، دقوس، سلطة", "kabsa", "meals", false, ["nuts"], 72, 48, 30)] },
  { key: "citybread", en: "City Bread", ar: "خبز المدينة", kind: "bakery", area: "mahmoud", addrEn: "Bin Mahmoud market, gate 2", addrAr: "سوق بن محمود، بوابة 2", lat: 25.2770, lng: 51.5085, phone: "+97450000004", owner: "Yousef", ownerAr: "يوسف", state: "approved", checked: true, qty: 12, offset: 95, kitchen: ["milk", "eggs"],
    items: [it("Bread and bun set", "خبز وصمولي", "2 loaves, 6 samoli, 4 milk buns", "رغيفان، 6 صامولي، 4 خبز حليب", "bread", "bakery", true, ["wheat", "milk"], 36, 28, 20)] },
  { key: "crystal", en: "Crystal Cakes", ar: "كيك كريستال", kind: "bakery", area: "mahmoud", addrEn: "Bin Mahmoud, beside the flower shop", addrAr: "بن محمود، بجانب محل الزهور", lat: 25.2812, lng: 51.5102, phone: "+97450000005", owner: "Lama", ownerAr: "لمى", state: "approved", checked: true, qty: 7, offset: 38, kitchen: ["nuts"],
    items: [it("Chocolate cake, half kilo", "كيكة شوكولاتة، نصف كيلو", "One half-kilo chocolate cake with cherries", "كيكة شوكولاتة نصف كيلو مع الكرز", "cake", "cake", true, ["wheat", "milk", "eggs"], 80, 56, 32)] },
  { key: "sahra", en: "Sahra Grill", ar: "مشويات السهرة", kind: "restaurant", area: "waab", addrEn: "Al Waab Street, building 7", addrAr: "شارع الوعب، مبنى 7", lat: 25.2641, lng: 51.4705, phone: "+97450000006", owner: "Majed", ownerAr: "ماجد", state: "approved", checked: true, qty: 9, offset: 45, kitchen: [],
    items: [it("Mixed grill for 2", "مشاوي مشكلة لشخصين", "2 kofta, 2 shish tawook, rice, bread", "2 كفتة، 2 شيش طاووق، رز، خبز", "kabsa", "meals", false, ["wheat"], 84, 58, 36)] },
  { key: "delight", en: "New Delight Bakery", ar: "مخبز البهجة", kind: "bakery", area: "waab", addrEn: "Al Waab, near the school", addrAr: "الوعب، قرب المدرسة", lat: 25.2598, lng: 51.4652, phone: "+97450000007", owner: "Salman", ownerAr: "سلمان", state: "pending", checked: true, qty: 0, offset: 0, kitchen: [], items: [] },
  { key: "beitdar", en: "Beit Al Dar Kitchen", ar: "مطبخ بيت الدار", kind: "home_kitchen", area: "lusail", addrEn: "Lusail, street 14", addrAr: "لوسيل، شارع 14", lat: 25.4184, lng: 51.5068, phone: "+97450000008", owner: "Nada", ownerAr: "ندى", state: "pending", checked: false, qty: 0, offset: 0, kitchen: [], items: [] },
];
export const CUSTOMERS = [["Sara", "+97455123456"], ["Khalid", "+97455110002"], ["Noura", "+97455110003"], ["Faisal", "+97455110004"], ["Reem", "+97455110005"], ["Omar", "+97455110006"], ["Aisha", "+97455110007"], ["Turki", "+97455110008"], ["Layan", "+97455110009"], ["Hassan", "+97455110010"]] as const;

const FEE = 200;
const PCT = 15;
export type Sale = { step: number; qty: number; userId: string; done: boolean };
export async function sampleOffer(tx: Tx, shopId: string, i: Item, o: { startsAt: Date; qty: number; sales: Sale[]; over: boolean }) {
  const at = (min: number) => new Date(o.startsAt.getTime() + min * 60_000);
  const prices = buildSteps(i.first, i.last, 4);
  const sold = o.sales.reduce((a, s) => a + s.qty, 0);
  const [offer] = await tx.insert(t.offers).values({
    shopId, titleEn: i.en, titleAr: i.ar, contentsEn: i.cEn, contentsAr: i.cAr, icon: i.icon, category: i.cat, veg: i.veg, allergens: i.al, usualPrice: i.usual, prices, stepMinutes: 30,
    qtyTotal: o.qty, qtyLeft: o.qty - sold, madeAt: at(-300), eatBefore: at(240), startsAt: o.startsAt, pickupEnd: at(150), announcedAt: o.startsAt, status: o.over ? "ended" : "live", endedAt: o.over ? at(150) : null,
  }).returning();
  const used = new Set<string>();
  const made = [];
  for (const [n, s] of o.sales.entries()) {
    let code = digits(4);
    while (used.has(code)) code = digits(4);
    used.add(code);
    const unit = prices[s.step]!;
    const food = unit * s.qty;
    const paidAt = at(s.step * 30 + 3 + ((n * 7) % 24));
    const [x] = await tx.insert(t.orders).values({ offerId: offer!.id, shopId, userId: s.userId, code, qty: s.qty, unitPrice: unit, step: s.step, foodTotal: food, fee: FEE, total: food + FEE, commission: commissionOf(food, PCT), commissionPct: PCT, status: s.done ? "picked_up" : "paid", holdExpiresAt: paidAt, payMethod: "naps", paidAt, pickedUpAt: s.done ? new Date(paidAt.getTime() + 18 * 60_000) : null, createdAt: paidAt }).returning();
    await tx.insert(t.payments).values({ orderId: x!.id, provider: "test", providerRef: `sample_${x!.id}`, method: "naps", amount: food + FEE, currency: "QAR", status: "paid", createdAt: paidAt });
    made.push(x!);
  }
  return { offer: offer!, orders: made };
}

/** With DEMO_MODE on, sample shops always have something on sale, so the app can be tried at any hour. */
export async function keepDemoOffers() {
  const shops = await db.select().from(t.shops).where(and(eq(t.shops.status, "approved"), like(t.shops.crNumber, `${DEMO_CR}%`)));
  if (!shops.length) return;
  const now = Date.now();
  const busy = new Set((await db.select({ id: t.offers.shopId }).from(t.offers).where(and(ne(t.offers.status, "ended"), gt(t.offers.pickupEnd, new Date(now + 20 * 60_000)), inArray(t.offers.shopId, shops.map((s) => s.id))))).map((r) => r.id));
  const idle = shops.filter((s) => !busy.has(s.id));
  if (!idle.length) return;
  const people = await db.select().from(t.users).where(inArray(t.users.phone, CUSTOMERS.slice(1).map((c) => c[1])));
  if (!people.length) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7003)`);
    for (const s of idle) {
      const d = SHOPS.find((x) => `${DEMO_CR}${x.key}` === s.crNumber);
      const item = d?.items[0];
      if (!d || !item) continue;
      const startsAt = new Date(Math.floor(now / 300_000) * 300_000 - d.offset * 60_000);
      const cur = Math.min(3, Math.floor(d.offset / 30));
      const who = (n: number) => people[(n + d.offset) % people.length]!.id;
      const sales: Sale[] = [];
      let left = d.qty - 4;
      for (let step = 0, n = 0; step <= cur && left > 0; step++) for (let k = 0; k < 2 && left > 0; k++, n++) {
        const qty = Math.min(left, 1 + ((n + d.offset) % 2));
        sales.push({ step, qty, userId: who(n), done: step < cur });
        left -= qty;
      }
      await sampleOffer(tx, s.id, item, { startsAt, qty: d.qty, sales, over: false });
    }
  });
  await offersChanged();
}
