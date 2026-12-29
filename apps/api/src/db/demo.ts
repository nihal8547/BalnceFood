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
  { key: "olaya", nameEn: "Al Olaya", nameAr: "العليا", lat: 24.6949, lng: 46.6853 },
  { key: "sulim", nameEn: "As Sulimaniyah", nameAr: "السليمانية", lat: 24.7056, lng: 46.7022 },
  { key: "malqa", nameEn: "Al Malqa", nameAr: "الملقا", lat: 24.8055, lng: 46.6103 },
  { key: "yasmin", nameEn: "Al Yasmin", nameAr: "الياسمين", lat: 24.8277, lng: 46.6433 },
];
const it = (en: string, ar: string, cEn: string, cAr: string, icon: FoodIcon, cat: Category, veg: boolean, al: Allergen[], usual: number, first: number, last: number): Item => ({ en, ar, cEn, cAr, icon, cat, veg, al, usual: usual * 100, first: first * 100, last: last * 100 });

export const SHOPS: DemoShop[] = [
  { key: "qamh", en: "Qamh Bakery", ar: "مخبز قمح", kind: "bakery", area: "olaya", addrEn: "Opposite Al Olaya bus stop, ground floor", addrAr: "مقابل موقف حافلات العليا، الدور الأرضي", lat: 24.6995, lng: 46.6882, phone: "+966500000001", owner: "Huda", ownerAr: "هدى", state: "approved", checked: true, qty: 10, offset: 70, kitchen: ["nuts"],
    items: [
      it("Bakery box", "بوكس المخبوزات", "4 cheese fatayer, 4 spinach fatayer, 2 coconut buns", "4 فطاير جبن، 4 فطاير سبانخ، 2 خبز جوز الهند", "fatayer", "bakery", true, ["wheat", "milk"], 48, 32, 20),
      it("Bread set", "طقم خبز", "1 toast loaf, 6 samoli, 4 burger buns", "رغيف توست، 6 صامولي، 4 خبز برجر", "bread", "bakery", true, ["wheat"], 30, 20, 12),
      it("Cake", "كيك", "2 slices of carrot cake, 2 slices of date cake", "شريحتان كيك جزر، شريحتان كيك تمر", "cake", "cake", true, ["wheat", "milk", "eggs", "nuts"], 56, 38, 24),
    ] },
  { key: "ummkhalid", en: "Umm Khalid Kitchen", ar: "مطبخ أم خالد", kind: "home_kitchen", area: "olaya", addrEn: "Behind the Olaya post office, shop 4", addrAr: "خلف بريد العليا، محل رقم 4", lat: 24.6883, lng: 46.6802, phone: "+966500000002", owner: "Maryam", ownerAr: "مريم", state: "approved", checked: true, qty: 14, offset: 62, kitchen: [],
    items: [it("Tamees and foul", "تميس وفول", "2 tamees breads, large foul with tomato and tahini", "خبزتا تميس، فول كبير بالطماطم والطحينة", "tamees", "meals", true, ["wheat"], 40, 30, 20), it("Jareesh bowl", "جريش", "Jareesh for 2 with fried onion", "جريش لشخصين مع البصل المحمّر", "kabsa", "meals", true, ["wheat", "milk"], 44, 32, 22)] },
  { key: "diwan", en: "Diwan Kitchen", ar: "مطبخ الديوان", kind: "restaurant", area: "olaya", addrEn: "Prince Sultan Road, next to the pharmacy", addrAr: "طريق الأمير سلطان، بجوار الصيدلية", lat: 24.7042, lng: 46.6794, phone: "+966500000003", owner: "Abdullah", ownerAr: "عبدالله", state: "approved", checked: true, qty: 12, offset: 40, kitchen: ["nuts", "milk"],
    items: [it("Chicken kabsa for 2", "كبسة دجاج لشخصين", "Half a chicken, kabsa rice, tomato salsa, salad", "نصف دجاجة، رز كبسة، دقوس، سلطة", "kabsa", "meals", false, ["nuts"], 72, 48, 30)] },
  { key: "citybread", en: "City Bread", ar: "خبز المدينة", kind: "bakery", area: "sulim", addrEn: "Al Sulimaniyah market, gate 2", addrAr: "سوق السليمانية، بوابة 2", lat: 24.7031, lng: 46.6959, phone: "+966500000004", owner: "Yousef", ownerAr: "يوسف", state: "approved", checked: true, qty: 12, offset: 95, kitchen: ["milk", "eggs"],
    items: [it("Bread and bun set", "خبز وصمولي", "2 loaves, 6 samoli, 4 milk buns", "رغيفان، 6 صامولي، 4 خبز حليب", "bread", "bakery", true, ["wheat", "milk"], 36, 28, 20)] },
  { key: "crystal", en: "Crystal Cakes", ar: "كيك كريستال", kind: "bakery", area: "sulim", addrEn: "Thalateen Street, beside the flower shop", addrAr: "شارع الثلاثين، بجانب محل الزهور", lat: 24.7083, lng: 46.6951, phone: "+966500000005", owner: "Lama", ownerAr: "لمى", state: "approved", checked: true, qty: 7, offset: 38, kitchen: ["nuts"],
    items: [it("Chocolate cake, half kilo", "كيكة شوكولاتة، نصف كيلو", "One half-kilo chocolate cake with cherries", "كيكة شوكولاتة نصف كيلو مع الكرز", "cake", "cake", true, ["wheat", "milk", "eggs"], 80, 56, 32)] },
  { key: "sahra", en: "Sahra Grill", ar: "مشويات السهرة", kind: "restaurant", area: "malqa", addrEn: "Anas Ibn Malik Road, Al Malqa", addrAr: "طريق أنس بن مالك، الملقا", lat: 24.8081, lng: 46.6132, phone: "+966500000006", owner: "Majed", ownerAr: "ماجد", state: "approved", checked: true, qty: 9, offset: 45, kitchen: [],
    items: [it("Mixed grill for 2", "مشاوي مشكلة لشخصين", "2 kofta, 2 shish tawook, rice, bread", "2 كفتة، 2 شيش طاووق، رز، خبز", "kabsa", "meals", false, ["wheat"], 84, 58, 36)] },
  { key: "delight", en: "New Delight Bakery", ar: "مخبز البهجة", kind: "bakery", area: "malqa", addrEn: "Al Malqa, near the school", addrAr: "الملقا، قرب المدرسة", lat: 24.8023, lng: 46.6071, phone: "+966500000007", owner: "Salman", ownerAr: "سلمان", state: "pending", checked: true, qty: 0, offset: 0, kitchen: [], items: [] },
  { key: "beitdar", en: "Beit Al Dar Kitchen", ar: "مطبخ بيت الدار", kind: "home_kitchen", area: "yasmin", addrEn: "Al Yasmin, street 14", addrAr: "الياسمين، شارع 14", lat: 24.8261, lng: 46.6451, phone: "+966500000008", owner: "Nada", ownerAr: "ندى", state: "pending", checked: false, qty: 0, offset: 0, kitchen: [], items: [] },
];
export const CUSTOMERS = [["Sara", "+966501234567"], ["Khalid", "+966501110002"], ["Noura", "+966501110003"], ["Faisal", "+966501110004"], ["Reem", "+966501110005"], ["Omar", "+966501110006"], ["Aisha", "+966501110007"], ["Turki", "+966501110008"], ["Layan", "+966501110009"], ["Hassan", "+966501110010"]] as const;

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
    const [x] = await tx.insert(t.orders).values({ offerId: offer!.id, shopId, userId: s.userId, code, qty: s.qty, unitPrice: unit, step: s.step, foodTotal: food, fee: FEE, total: food + FEE, commission: commissionOf(food, PCT), commissionPct: PCT, status: s.done ? "picked_up" : "paid", holdExpiresAt: paidAt, payMethod: "mada", paidAt, pickedUpAt: s.done ? new Date(paidAt.getTime() + 18 * 60_000) : null, createdAt: paidAt }).returning();
    await tx.insert(t.payments).values({ orderId: x!.id, provider: "test", providerRef: `sample_${x!.id}`, method: "mada", amount: food + FEE, currency: "SAR", status: "paid", createdAt: paidAt });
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
