import { MARKETS, type GeneralSettings, type Market, type OtpSettings, type PayMethod, type PricingSettings } from "@daraj/shared";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "../db";
import { cached, dropCache } from "./redis";

const text = (max: number) => z.string().trim().max(max);

export const generalSchema = z.object({
  appNameEn: text(40).min(1),
  appNameAr: text(40).min(1),
  supportPhone: text(20),
  supportWhatsapp: text(20),
  maintenance: z.boolean(),
  termsEn: text(20_000),
  termsAr: text(20_000),
  privacyEn: text(20_000),
  privacyAr: text(20_000),
}) satisfies z.ZodType<GeneralSettings>;

const validZone = (z: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: z });
    return true;
  } catch {
    return false;
  }
};
export const marketSchema = z.object({
  country: z.string().length(2),
  countryEn: text(60).min(1),
  countryAr: text(60).min(1),
  currency: z.string().length(3),
  symbolEn: text(8).min(1),
  symbolAr: text(8).min(1),
  dial: z.string().regex(/^\d{1,4}$/),
  phoneDigits: z.number().int().min(6).max(12),
  phoneExample: text(20),
  timezone: z.string().refine(validZone),
  payMethods: z.array(z.enum(["apple_pay", "mada", "naps", "benefit", "upi", "card"])).min(1) as z.ZodType<PayMethod[]>,
}) satisfies z.ZodType<Market>;

export const pricingSchema = z.object({
  commissionPct: z.number().int().min(0).max(60),
  platformFee: z.number().int().min(0).max(100_000),
  stepMinutes: z.number().int().min(5).max(120),
  stepCount: z.number().int().min(2).max(6),
  holdMinutes: z.number().int().min(2).max(15),
  lastBuyMinutes: z.number().int().min(0).max(60),
}) satisfies z.ZodType<PricingSettings>;

export type OtpConfig = Omit<OtpSettings, "apiKeySet" | "apiKeyHint"> & { apiKeySealed: string | null; apiKeyHint: string };

/** Keys are kept encrypted. The rest is safe to show in the admin panel. */
export type PushConfig = { enabled: boolean; fcmProject: string; fcmEmail: string; fcmSealed: string | null; apnsKeyId: string; apnsTeamId: string; apnsBundleId: string; apnsSandbox: boolean; apnsSealed: string | null };

const LEGAL_EN = {
  terms: "Shops list food that is safe to eat but left over near closing time. The price drops in steps until the last step.\n\nWhen you pay, the price is locked and the food is kept for you until the pickup time shown on your order. You collect it from the shop. There is no delivery.\n\nIf you do not arrive in time there is no refund. If the shop was closed, had nothing left, or gave you food that was not safe or not what you ordered, tell us in the app and we will refund you in full.\n\nCheck the allergens on each offer. Kitchens may handle other allergens too.",
  privacy: "We keep your phone number, the area you choose, and your orders, so that the app works. Shops see your first name and order, not your phone number.\n\nYour location is used only to show nearby shops. Card details go to the payment company and are never stored by us.\n\nYou can ask us to delete your account from the help page.",
};
const LEGAL_AR = {
  terms: "تعرض المحلات طعامًا صالحًا للأكل متبقيًا قرب وقت الإغلاق، وينخفض السعر درجة درجة حتى آخر درجة.\n\nعند الدفع يثبت السعر ويُحفظ الطعام لك حتى وقت الاستلام الظاهر في طلبك. الاستلام من المحل، ولا يوجد توصيل.\n\nإذا لم تصل في الوقت المحدد فلا يُسترد المبلغ. وإذا كان المحل مغلقًا أو نفد الطعام أو كان غير صالح أو مختلفًا عن طلبك، فأخبرنا من التطبيق ونعيد لك المبلغ كاملًا.\n\nراجع مسببات الحساسية في كل عرض، فقد يستخدم المطبخ مواد أخرى أيضًا.",
  privacy: "نحتفظ برقم جوالك والحي الذي تختاره وطلباتك ليعمل التطبيق. ترى المحلات اسمك الأول وطلبك فقط، ولا ترى رقمك.\n\nنستخدم موقعك لعرض المحلات القريبة فقط. وتذهب بيانات البطاقة إلى شركة الدفع ولا نحتفظ بها.\n\nيمكنك طلب حذف حسابك من صفحة المساعدة.",
};

export const DEFAULTS = {
  general: { appNameEn: "Daraj", appNameAr: "درج", supportPhone: "", supportWhatsapp: "", maintenance: false, termsEn: LEGAL_EN.terms, termsAr: LEGAL_AR.terms, privacyEn: LEGAL_EN.privacy, privacyAr: LEGAL_AR.privacy } as GeneralSettings,
  market: MARKETS.QA as Market,
  pricing: { commissionPct: 15, platformFee: 200, stepMinutes: 30, stepCount: 4, holdMinutes: 5, lastBuyMinutes: 15 } as PricingSettings,
  otp: {
    enabled: false, testMode: false, baseUrl: "https://api.webbea.qa", path: "/send-otp", method: "POST", auth: "bearer", authName: "Authorization",
    apiKeySealed: null, apiKeyHint: "", contentType: "json", body: '{\n  "phone": "{{phone}}",\n  "otp": "{{otp}}",\n  "message": "{{message}}"\n}',
    phoneFormat: "digits", successField: "", successValue: "",
    messageEn: "{{otp}} is your {{app}} code. It expires in 5 minutes. Do not share it.",
    messageAr: "{{otp}} هو رمز الدخول إلى {{app}}. ينتهي خلال 5 دقائق. لا تشاركه مع أحد.",
  } as OtpConfig,
  /** Where people may sign in from: the Gulf, and the countries most people living there keep their WhatsApp number from. */
  signin: { countries: "QA SA AE KW BH OM IN PK BD NP LK PH EG JO LB SY PS IQ YE SD TN MA DZ LY IR TR GB IE US CA FR DE IT ES NL AU ID MY SG TH VN CN KR JP KE ET UG NG GH SO ZA AF RU UA".split(" ") },
  push: { enabled: true, fcmProject: "", fcmEmail: "", fcmSealed: null, apnsKeyId: "", apnsTeamId: "", apnsBundleId: "com.balncefood.daraj", apnsSandbox: false, apnsSealed: null } as PushConfig,
};
type Settings = typeof DEFAULTS;
export type SettingKey = keyof Settings;

export const getSetting = <K extends SettingKey>(key: K): Promise<Settings[K]> =>
  cached(`setting:${key}`, 60, async () => {
    const [row] = await db.select().from(t.settings).where(sql`${t.settings.key} = ${key}`);
    return { ...DEFAULTS[key], ...((row?.value as object | undefined) ?? {}) } as Settings[K];
  });

export async function saveSetting<K extends SettingKey>(key: K, value: Settings[K]) {
  await db.insert(t.settings).values({ key, value }).onConflictDoUpdate({ target: t.settings.key, set: { value, updatedAt: new Date() } });
  await dropCache(`setting:${key}`);
}
