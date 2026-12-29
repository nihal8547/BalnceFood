import type { Lang, Market } from "@daraj/shared";

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(lang: Lang, timeZone: string, o: Intl.DateTimeFormatOptions) {
  const k = lang + timeZone + JSON.stringify(o);
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn-ca-gregory" : "en-GB", { timeZone, ...o })));
  return f;
}
const part = (d: Date, tz: string) => {
  const p = Object.fromEntries(fmt("en", tz, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour), m: Number(p.minute) };
};

/** 20:30 becomes 8:30, as on the price steps. */
export const clock = (d: Date, tz: string) => {
  const { h, m } = part(d, tz);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}`;
};
/** 8:30 pm / 8:30 م */
export const clockLong = (d: Date, tz: string, lang: Lang) => {
  const pm = part(d, tz).h >= 12;
  return `${clock(d, tz)} ${lang === "ar" ? (pm ? "م" : "ص") : pm ? "pm" : "am"}`;
};
export const hhmmLabel = (hhmm: string, lang: Lang) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${lang === "ar" ? (h >= 12 ? "م" : "ص") : h >= 12 ? "pm" : "am"}`;
};
export const dayKey = (d: Date, tz: string) => part(d, tz).day;
export const hourMinute = (d: Date, tz: string) => {
  const { h, m } = part(d, tz);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};
export const shortDate = (d: Date, tz: string, lang: Lang) => fmt(lang, tz, { day: "numeric", month: lang === "ar" ? "long" : "short" }).format(d);
export const longDate = (d: Date, tz: string, lang: Lang) => fmt(lang, tz, { weekday: "long", day: "numeric", month: "long" }).format(d);
export const weekday = (d: Date, tz: string, lang: Lang) => {
  const s = fmt(lang, tz, { weekday: lang === "ar" ? "long" : "short" }).format(d);
  return lang === "ar" ? s.replace(/^ال/, "") : s;
};
export const dateTime = (d: Date, tz: string, lang: Lang) => `${fmt(lang, tz, { day: "numeric", month: "long" }).format(d)}${lang === "ar" ? "،" : ","} ${clockLong(d, tz, lang)}`;

/** The moment a wall-clock time happens in the market's time zone. */
export function atLocal(day: string, hhmm: string, tz: string): Date {
  const guess = new Date(`${day}T${hhmm}:00Z`);
  const p = part(guess, tz);
  const shown = new Date(`${p.day}T${String(p.h).padStart(2, "0")}:${String(p.m).padStart(2, "0")}:00Z`);
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
}
export const addDays = (day: string, n: number) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** Midday of a calendar day, safe for printing its name. */
export const middayOf = (day: string, tz: string) => atLocal(day, "12:00", tz);

export const kmLabel = (m: number, lang: Lang) => (m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)} ${lang === "ar" ? "م" : "m"}` : `${(m / 1000).toFixed(1).replace(/\.0$/, "")} ${lang === "ar" ? "كم" : "km"}`);

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.sqrt(h)));
}

/** Money for sentences written by the server. Screens format their own amounts. */
export const money = (n: number, m: Market, lang: Lang) => {
  const v = (n / 100).toLocaleString("en-US", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return lang === "ar" ? `${v} ${m.symbolAr}` : `${m.symbolEn} ${v}`;
};
