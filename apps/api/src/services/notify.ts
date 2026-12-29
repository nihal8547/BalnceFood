import type { Lang, Market, NotificationView } from "@daraj/shared";
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, t, type Db, type Tx } from "../db";
import { getSetting } from "../lib/settings";
import { clock, dayKey, money, shortDate, weekday } from "../lib/time";

type Params = Record<string, string | number>;
type Kind = "price" | "last_one" | "saved_offer" | "nearby_offer" | "offers_started" | "pickup_ending" | "rate" | "refunded" | "complaint_rejected" | "shop_status" | "shop_remind" | "shop_order" | "promo";
export type PushText = { title: string; body: string; link: string; channel: "deals" | "orders" | "news"; ttlSec: number };

const pick = (p: Params, key: string, lang: Lang) => String(p[`${key}${lang === "ar" ? "Ar" : "En"}`] ?? "");

const TEXT: Record<Kind, (p: Params, lang: Lang, m: Market) => [string, string]> = {
  price: (p, l, m) => l === "ar" ? [`وصل سعر ${pick(p, "title", l)} إلى ${money(+p.price!, m, l)}`, `بقي ${p.left} لدى ${pick(p, "shop", l)}.`] : [`${pick(p, "title", l)} is now ${money(+p.price!, m, l)}`, `${pick(p, "shop", l)} has ${p.left} left.`],
  last_one: (p, l, m) => l === "ar" ? [`بقي واحد فقط: ${pick(p, "title", l)}`, `${pick(p, "shop", l)}، بسعر ${money(+p.price!, m, l)}.`] : [`Only 1 left: ${pick(p, "title", l)}`, `${pick(p, "shop", l)}, at ${money(+p.price!, m, l)}.`],
  saved_offer: (p, l, m) => l === "ar" ? [`عرض جديد من ${pick(p, "shop", l)}`, `من محلاتك المفضلة. ${pick(p, "title", l)} ابتداءً من ${money(+p.price!, m, l)}.`] : [`New offer at ${pick(p, "shop", l)}`, `One of your saved shops. ${pick(p, "title", l)} from ${money(+p.price!, m, l)}.`],
  nearby_offer: (p, l, m) => l === "ar" ? [`عرض قريب منك: ${pick(p, "title", l)}`, `${pick(p, "shop", l)}، ابتداءً من ${money(+p.price!, m, l)}.`] : [`New nearby: ${pick(p, "title", l)}`, `${pick(p, "shop", l)}, from ${money(+p.price!, m, l)}.`],
  offers_started: (p, l) => l === "ar" ? ["بدأت عروض اليوم", `${pick(p, "shop", l)} أضاف أول عرض قريب منك.`] : ["Today’s offers have started", `${pick(p, "shop", l)} posted the first one near you.`],
  pickup_ending: (p, l) => l === "ar" ? [`استلم ${pick(p, "title", l)} قبل ${p.until}`, `${pick(p, "shop", l)}. الرمز ${p.code}.`] : [`Pick up your ${pick(p, "title", l).toLowerCase()} before ${p.until}`, `${pick(p, "shop", l)}. Your code is ${p.code}.`],
  rate: (p, l) => l === "ar" ? [`كيف كان ${pick(p, "title", l)}؟`, "أضف تقييمك."] : [`How was the ${pick(p, "title", l).toLowerCase()}?`, "Leave a rating."],
  refunded: (p, l, m) => l === "ar" ? [`تم رد ${money(+p.total!, m, l)}`, `عن طلب ${pick(p, "title", l)}.`] : [`${money(+p.total!, m, l)} refunded`, `For your ${pick(p, "title", l).toLowerCase()} order.`],
  complaint_rejected: (p, l) => l === "ar" ? ["راجعنا شكواك", String(p.note || `لم نتمكن من رد مبلغ ${pick(p, "title", l)}.`)] : ["We reviewed your complaint", String(p.note || `We could not refund the ${pick(p, "title", l).toLowerCase()}.`)],
  shop_status: (p, l) => {
    const s = String(p.status);
    const en: Record<string, [string, string]> = { approved: ["Your shop is live", "You can post your first offer now."], needs_info: ["We need more details about your shop", String(p.note ?? "")], paused: ["Your shop is paused", String(p.note || "Contact support to reopen it.")], rejected: ["We could not approve your shop", String(p.note ?? "")] };
    const ar: Record<string, [string, string]> = { approved: ["تم تفعيل محلك", "يمكنك نشر أول عرض الآن."], needs_info: ["نحتاج معلومات إضافية عن محلك", String(p.note ?? "")], paused: ["تم إيقاف محلك مؤقتًا", String(p.note || "تواصل مع الدعم لإعادة تفعيله.")], rejected: ["لم نتمكن من قبول محلك", String(p.note ?? "")] };
    return (l === "ar" ? ar : en)[s] ?? [s, ""];
  },
  shop_remind: (_p, l) => l === "ar" ? ["ماذا بقي لديك اليوم؟", "أضف عرضًا قبل الإغلاق."] : ["Anything left today?", "Post an offer before you close."],
  promo: (p, l) => [pick(p, "title", l), pick(p, "body", l)],
  shop_order: (p, l) => l === "ar" ? [`طلب جديد: ${pick(p, "title", l)} × ${p.qty}`, `الرمز ${p.code}`] : [`New order: ${pick(p, "title", l)} × ${p.qty}`, `Code ${p.code}`],
};

/** How a notice is shown on the phone, and how long it is still worth delivering. */
const HOW: Partial<Record<Kind, [PushText["channel"], number]>> = { price: ["deals", 1_800], last_one: ["deals", 900], saved_offer: ["deals", 3_600], nearby_offer: ["deals", 3_600], offers_started: ["deals", 3_600], pickup_ending: ["orders", 1_800], rate: ["news", 86_400], shop_remind: ["news", 7_200], promo: ["news", 21_600] };
export function pushText(kind: string, params: Params, link: string | null, lang: Lang, m: Market): PushText | null {
  const make = TEXT[kind as Kind];
  if (!make) return null;
  const [title, body] = make(params, lang, m);
  const [channel, ttlSec] = HOW[kind as Kind] ?? ["orders", 86_400];
  return { title, body, link: link ?? "/notifications", channel, ttlSec };
}

export const notify = (tx: Db | Tx, userIds: string[], kind: Kind, params: Params, link: string | null = null) =>
  userIds.length ? tx.insert(t.notifications).values(userIds.map((userId) => ({ userId, kind, params, link }))) : Promise.resolve();

export async function listNotifications(userId: string, lang: Lang): Promise<NotificationView[]> {
  const m = await getSetting("market");
  const rows = await db.select().from(t.notifications).where(eq(t.notifications.userId, userId)).orderBy(desc(t.notifications.createdAt)).limit(60);
  const now = new Date();
  const today = dayKey(now, m.timezone);
  const unread = rows.filter((r) => !r.readAt).map((r) => r.id);
  if (unread.length) await db.update(t.notifications).set({ readAt: now }).where(inArray(t.notifications.id, unread));
  return rows.flatMap((r) => {
    const make = TEXT[r.kind as Kind];
    if (!make) return [];
    const [title, body] = make(r.params, lang, m);
    const isToday = dayKey(r.createdAt, m.timezone) === today;
    const recent = now.getTime() - r.createdAt.getTime() < 6 * 86_400_000;
    return [{ id: r.id, kind: r.kind, title, body, link: r.link, read: !!r.readAt, today: isToday, timeLabel: isToday ? clock(r.createdAt, m.timezone) : recent ? weekday(r.createdAt, m.timezone, lang) : shortDate(r.createdAt, m.timezone, lang) }];
  });
}
export const unreadCount = async (userId: string) => (await db.select({ n: count() }).from(t.notifications).where(and(eq(t.notifications.userId, userId), isNull(t.notifications.readAt))))[0]!.n;
