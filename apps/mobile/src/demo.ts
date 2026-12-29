import type { AppConfig, Lang } from "@daraj/shared";
import { ApiFail } from "./api-fail";
import data from "./demo-data.json";

/**
 * Preview mode. It plays back answers recorded from the real API (scripts/record-demo.mjs), so the app can be tried without a server.
 * Nothing here is used once the app talks to a server.
 */
type Page = Partial<Record<Lang, unknown>>;
type Act = { answer: unknown; then: Record<string, Page> };
type Side = { pages: Record<string, Page>; acts: Record<string, Act> };
const all = data as unknown as { offer: string; wrong: Record<Lang, string>; failed: Record<Lang, string>; customer: Side; shop: Side };

let side: Side = all.customer;
let changed: Record<string, Page> = {};
let me: Record<string, unknown> = {};
let mine: { id: string; got: boolean }[] = [];
export function demoStart(as: "customer" | "shop") {
  side = all[as];
  changed = {};
  me = {};
  mine = [];
}

export async function demoRequest<R>(method: string, path: string, body: Record<string, unknown> | undefined, lang: Lang): Promise<R> {
  await new Promise((r) => setTimeout(r, 150));
  const page = (p: string) => (changed[p] ?? side.pages[p])?.[lang];
  const done = { ok: true } as R;
  const play = (name: string): R => {
    const a = side.acts[name];
    if (!a) return done;
    changed = { ...changed, ...a.then };
    const from = (a.answer as { from?: string }).from;
    return (from ? page(from) : a.answer) as R;
  };
  const id = path.split("/").find((x) => /^[0-9a-f-]{36}$/.test(x)) ?? "";

  // A build without a server: any number and the test code open the preview.
  if (path === "/auth/otp") {
    const list = (page("/config") as AppConfig).phoneCountries;
    const typed = String(body?.phone).replace(/[^\d+]/g, "");
    return { phone: typed.startsWith("+") ? typed : `+${list.find((c) => c.code === body?.country)?.dial ?? list[0]!.dial}${typed.replace(/^0/, "")}`, resendInSec: 30, testCode: "123456" } as R;
  }
  if (path === "/auth/verify") {
    if (body?.code !== "123456") throw new ApiFail(400, "otp_wrong", lang === "ar" ? "الرمز غير صحيح." : "That code is not right.");
    return done;
  }
  if (path === "/me") {
    if (body) me = { ...me, ...body, ...(body.alerts ? { alerts: { ...(me.alerts as object), ...(body.alerts as object) } } : {}) };
    const base = page("/me") as { alerts: object };
    return { ...base, ...me, lang, alerts: { ...base.alerts, ...(me.alerts as object) } } as R;
  }
  if (path === "/orders" && method === "GET") {
    const base = page("/orders") as { active: unknown[]; past: unknown[] };
    const list = (got: boolean) => mine.filter((o) => o.got === got).map((o) => page(`/orders/${o.id}`));
    return { active: [...list(false), ...base.active], past: [...list(true), ...base.past] } as R;
  }
  if (method === "GET") {
    const hit = page(path) ?? (path.startsWith("/offers?") ? page("/offers?sort=near") : path.startsWith("/areas") ? page("/areas?q=") : path.startsWith("/my-shop/offers/") ? page(`/my-shop/offers/${all.offer}`) : undefined);
    if (hit === undefined) throw new ApiFail(404, "not_found", lang === "ar" ? "غير متوفر في العرض التجريبي." : "Not part of the preview.");
    return structuredCloneSafe(hit) as R;
  }
  if (path === "/orders") return play(`hold ${String(body?.offerId)}`);
  if (path.endsWith("/pay")) {
    if (body?.simulateFailure) throw new ApiFail(402, "payment_failed", all.failed[lang]);
    mine = [{ id, got: false }, ...mine];
    return play(`pay ${id}`);
  }
  if (path === `/orders/${id}` && method === "PATCH") return play(`qty${Math.min(2, Number(body?.qty))} ${id}`);
  if (path.endsWith("/collected")) {
    mine = mine.map((o) => (o.id === id ? { id, got: true } : o));
    return play(`got ${id}`);
  }
  if (path === "/my-shop/check") {
    const o = (page("/my-shop/orders") as { waiting: { code: string }[] }).waiting.find((x) => x.code === body?.code);
    if (!o) throw new ApiFail(404, "code_wrong", all.wrong[lang]);
    return o as R;
  }
  if (path.endsWith("/hand-over")) return play(`hand ${id}`);
  if (path === "/my-shop/preview") {
    // A drawing for the preview only. With a server, the API works the steps out.
    const [a, b] = [Number(body?.firstPrice), Number(body?.lastPrice)];
    const [h = 19, m = 0] = String(body?.start).split(":").map(Number);
    return { steps: [0, 1, 2, 3].map((i) => { const x = h * 60 + m + i * 30; return { price: Math.round((a - ((a - b) * i) / 3) / 100) * 100, label: `${Math.floor(x / 60) % 12 || 12}:${String(x % 60).padStart(2, "0")}` }; }), netMin: Math.round(b * 0.85), netMax: Math.round(a * 0.85), commissionPct: 15 } as R;
  }
  if (path === "/my-shop/offers" || path === "/my-shop/offers/repeat") return { id: all.offer } as R;
  if (path.startsWith("/my-shop/offers/")) return play(body?.end ? "end" : body?.stock ? (body.stock === 1 ? "more" : "less") : body?.hold ? "hold" : "release");
  if (path === "/my-shop" || path.startsWith("/my-shop/staff")) return { ...(page("/my-shop") as object), ...(path === "/my-shop" ? body : {}) } as R;
  return done;
}
const structuredCloneSafe = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;
