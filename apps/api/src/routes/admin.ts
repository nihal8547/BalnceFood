import { MARKETS, PERMISSIONS } from "@daraj/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { fail } from "../lib/errors";
import { checkProviderUrl } from "../lib/otpProvider";
import { generalSchema, getSetting, marketSchema, pricingSchema, saveSetting } from "../lib/settings";
import * as admin from "../services/admin";
import * as auth from "../services/auth";
import * as files from "../services/files";
import * as push from "../services/push";
import { isQuiet } from "../services/clock";
import { limitOrThrow } from "../lib/rateLimit";
import { allPhoneCountries, isPhoneCountry, phoneCountryCodes, phoneOf } from "../lib/phone";
import { hourMinute } from "../lib/time";
import { testPayments } from "../services/payments";
import { adminOf, idOf, line, parse } from "./helpers";

const password = z.string().min(10).max(200);
const page = z.object({ q: z.string().max(60).default(""), page: z.coerce.number().int().min(0).max(1_000).default(0) });
const ok = { ok: true };
const goodTemplate = (s: string) => {
  try {
    const v = JSON.parse(s);
    return !!v && typeof v === "object" && !Array.isArray(v) && /\{\{\s*(otp|message)\s*\}\}/.test(s);
  } catch {
    return false;
  }
};

export async function adminRoutes(app: FastifyInstance) {
  app.post("/auth/login", (req) => {
    const b = parse(z.object({ email: z.string().max(200), password: z.string().max(200) }), req.body);
    return auth.adminLogin(b.email, b.password, req.ip);
  });
  const token = z.object({ refreshToken: z.string().min(20).max(200) });
  app.post("/auth/refresh", (req) => auth.refresh(parse(token, req.body).refreshToken, "admin"));
  app.post("/auth/logout", async (req) => (await auth.closeSession(parse(token, req.body).refreshToken), ok));
  app.get("/me", async (req) => ({ ...admin.adminMe(await adminOf(req)), market: await getSetting("market"), appName: (await getSetting("general"))[req.lang === "ar" ? "appNameAr" : "appNameEn"], testPayments: testPayments(), testOtp: await auth.otpTestMode() }));
  app.post("/me/password", async (req) => {
    const a = await adminOf(req);
    const b = parse(z.object({ current: z.string().max(200), next: password }), req.body);
    const who = await auth.readAccess(req.headers.authorization, "admin");
    await auth.changePassword(a.id, who!.sid, b.current, b.next);
    return ok;
  });

  /* daily work, by permission */
  app.get("/today", async (req) => {
    const a = await adminOf(req);
    if (a.mustChangePassword) return fail(403, "forbidden");
    return admin.today(req.lang);
  });
  const status = z.enum(["pending", "needs_info", "approved", "paused", "rejected"]);
  app.get("/shops", async (req) => {
    await adminOf(req, "shops");
    const b = parse(page.extend({ status: status.optional() }), req.query);
    return admin.shops(req.lang, b.q, b.status);
  });
  app.get("/shops/:id", async (req) => (await adminOf(req, "shops"), admin.shopDetail(idOf(req), req.lang)));
  app.patch("/shops/:id", async (req) => {
    const a = await adminOf(req, "shops");
    const b = parse(z.object({ licenceOk: z.boolean(), ibanOk: z.boolean(), visitAt: z.iso.datetime({ offset: true }).nullable(), visitDone: z.boolean(), status, note: line(0, 500), nameEn: line(2, 60), nameAr: line(2, 60), commissionPct: z.number().int().min(0).max(60).nullable() }).partial(), req.body);
    await admin.changeShop(a, idOf(req), b);
    return admin.shopDetail(idOf(req), req.lang);
  });
  app.post("/shops/:id/reopen-offers", async (req) => (await admin.reopenShopOffers(await adminOf(req, "complaints"), idOf(req)), ok));
  app.get("/offers", async (req) => (await adminOf(req, "offers"), admin.offers(req.lang, parse(z.object({ scope: z.enum(["live", "past"]).default("live") }), req.query).scope)));
  app.patch("/offers/:id", async (req) => (await admin.setOfferStatus(await adminOf(req, "offers"), idOf(req), parse(z.object({ status: z.enum(["live", "paused", "ended"]) }), req.body).status), ok));
  app.get("/orders", async (req) => {
    await adminOf(req, "orders");
    const b = parse(page.extend({ status: z.enum(["held", "paid", "picked_up", "expired", "cancelled", "refunded", "no_show"]).optional() }), req.query);
    return admin.orders(req.lang, b.q, b.status, b.page);
  });
  app.post("/orders/:id/refund", async (req) => (await admin.refundOrder(await adminOf(req, "orders"), idOf(req), parse(z.object({ note: line(3, 500) }), req.body).note), ok));
  app.get("/complaints", async (req) => (await adminOf(req, "complaints"), admin.complaints(req.lang, parse(z.object({ scope: z.enum(["open", "closed"]).default("open") }), req.query).scope)));
  app.post("/complaints/:id/resolve", async (req) => {
    const a = await adminOf(req, "complaints");
    const b = parse(z.object({ action: z.enum(["refund", "reject"]), note: line(0, 500).default("") }), req.body);
    await admin.resolveComplaint(a, idOf(req), b.action, b.note);
    return ok;
  });
  const scope = z.object({ scope: z.enum(["due", "today", "sent"]).default("due") });
  app.get("/payouts", async (req) => (await adminOf(req, "payouts"), admin.payouts(req.lang, parse(scope, req.query).scope)));
  app.get("/payouts.csv", async (req, reply) => {
    await adminOf(req, "payouts");
    const s = parse(scope, req.query).scope;
    return reply.type("text/csv; charset=utf-8").header("content-disposition", `attachment; filename="payouts-${s}.csv"`).send(await admin.payoutsCsv(req.lang, s));
  });
  app.post("/payouts/sent", async (req) => ({ sent: await admin.markPayoutsSent(await adminOf(req, "payouts"), parse(z.object({ ids: z.array(z.uuid()).min(1).max(500) }), req.body).ids) }));
  app.get("/customers", async (req) => {
    await adminOf(req, "customers");
    const b = parse(page, req.query);
    return admin.customers(req.lang, b.q, b.page);
  });
  app.patch("/customers/:id", async (req) => (await admin.blockCustomer(await adminOf(req, "customers"), idOf(req), parse(z.object({ blocked: z.boolean() }), req.body).blocked), ok));
  app.get("/files/:id", async (req, reply) => {
    const f = await files.getFile(idOf(req));
    await adminOf(req, f.kind === "complaint" ? "complaints" : "shops");
    return reply.type(f.mime).header("cache-control", "private, max-age=3600").send(files.streamFile(f.id));
  });

  /* super admin only */
  app.get("/settings", async (req) => {
    await adminOf(req, "super");
    return { general: await getSetting("general"), market: await getSetting("market"), pricing: await getSetting("pricing"), presets: MARKETS, signin: { countries: await phoneCountryCodes() }, allCountries: allPhoneCountries(req.lang) };
  });
  for (const [key, schema] of [["general", generalSchema], ["market", marketSchema], ["pricing", pricingSchema]] as const)
    app.put(`/settings/${key}`, async (req) => {
      const a = await adminOf(req, "super");
      await saveSetting(key, parse(schema, req.body) as never);
      await admin.audit(a, `settings.${key}`);
      return ok;
    });
  app.get("/settings/otp", async (req) => (await adminOf(req, "super"), admin.otpSettings()));
  app.put("/settings/otp", async (req) => {
    const a = await adminOf(req, "super");
    const b = parse(z.object({
      enabled: z.boolean(), testMode: z.boolean(), baseUrl: z.string().trim().max(300), path: z.string().trim().max(300), method: z.enum(["POST", "GET"]), auth: z.enum(["bearer", "header", "query", "none"]), authName: z.string().trim().regex(/^[\w-]*$/).max(60),
      body: z.string().max(4_000).refine(goodTemplate, "Must be a JSON object that includes {{otp}} or {{message}}"),
      contentType: z.enum(["json", "form"]), phoneFormat: z.enum(["plus", "digits"]), successField: z.string().trim().max(100), successValue: z.string().trim().max(100),
      messageEn: z.string().min(5).max(500).includes("{{otp}}"), messageAr: z.string().min(5).max(500).includes("{{otp}}"), apiKey: z.string().trim().max(2_000).optional(),
    }), req.body);
    if (!checkProviderUrl(b.baseUrl, b.path)) return fail(400, "bad_request", { details: [{ field: "baseUrl", message: "Use an https address" }] });
    await admin.saveOtp(a, b);
    return admin.otpSettings();
  });
  app.post("/settings/otp/test", async (req) => admin.testOtp(await adminOf(req, "super"), parse(z.object({ phone: z.string().min(6).max(24) }), req.body).phone, req.lang));
  app.get("/settings/otp/log", async (req) => (await adminOf(req, "super"), admin.otpLog(req.lang)));
  app.put("/settings/signin", async (req) => {
    const a = await adminOf(req, "super");
    const b = parse(z.object({ countries: z.array(z.string().refine(isPhoneCountry)).min(1).max(300) }), req.body);
    await saveSetting("signin", { countries: [...new Set(b.countries)] });
    await admin.audit(a, "settings.signin", "", `${b.countries.length} countries`);
    return { ok: true };
  });
  app.get("/settings/push", async (req) => (await adminOf(req, "super"), push.pushSettings()));
  app.put("/settings/push", async (req) => {
    const a = await adminOf(req, "super");
    const code = z.string().trim().regex(/^[A-Z0-9]{10}$|^$/);
    const b = parse(z.object({ enabled: z.boolean(), fcmJson: z.string().trim().max(10_000).optional(), apnsKey: z.string().trim().max(5_000).optional(), apnsKeyId: code, apnsTeamId: code, apnsBundleId: z.string().trim().regex(/^[\w.-]{3,155}$/), apnsSandbox: z.boolean() }), req.body);
    await push.savePush(b);
    await admin.audit(a, "settings.push", "", [b.fcmJson && "Firebase key changed", b.apnsKey && "Apple key changed"].filter(Boolean).join(", "));
    return push.pushSettings();
  });
  app.get("/settings/push/stats", async (req) => (await adminOf(req, "super"), push.pushStats()));
  app.post("/settings/push/test", async (req) => {
    const a = await adminOf(req, "super");
    await limitOrThrow(`pushtest:${a.id}`, { limit: 30, windowSec: 3600 });
    const phone = await phoneOf(parse(z.object({ phone: z.string().min(6).max(24) }), req.body).phone);
    const g = await getSetting("general");
    const r = await push.testPush(phone, req.lang === "ar" ? { title: g.appNameAr, body: "وصلت رسالة التجربة. الإشعارات تعمل." } : { title: g.appNameEn, body: "The test arrived. Notifications work." });
    await admin.audit(a, "push.test", phone, r.map((x) => `${x.platform}: ${x.ok ? "sent" : x.detail}`).join(", ").slice(0, 300));
    return r;
  });
  app.post("/push/send", async (req) => {
    const a = await adminOf(req, "super");
    const b = parse(z.object({ titleEn: line(3, 60), titleAr: line(3, 60), bodyEn: line(3, 160), bodyAr: line(3, 160) }), req.body);
    await limitOrThrow("broadcast", { limit: 5, windowSec: 86_400 });
    const people = await push.broadcast(b, isQuiet(hourMinute(new Date(), (await getSetting("market")).timezone)));
    await admin.audit(a, "push.send", b.titleEn, `${people} people`);
    return { people };
  });
  const area = z.object({ nameEn: line(2, 60), nameAr: line(2, 60), cityEn: line(2, 60), cityAr: line(2, 60), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), active: z.boolean() });
  app.get("/areas", async (req) => (await adminOf(req, "super"), admin.allAreas()));
  app.post("/areas", async (req) => (await admin.saveArea(await adminOf(req, "super"), null, parse(area, req.body)), ok));
  app.put("/areas/:id", async (req) => (await admin.saveArea(await adminOf(req, "super"), idOf(req), parse(area, req.body)), ok));
  app.delete("/areas/:id", async (req) => (await admin.removeArea(await adminOf(req, "super"), idOf(req)), ok));
  const person = z.object({ name: line(2, 60), role: z.enum(["super_admin", "admin"]), permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length) });
  app.get("/admins", async (req) => (await adminOf(req, "super"), admin.adminUsers(req.lang)));
  app.post("/admins", async (req) => (await admin.addAdmin(await adminOf(req, "super"), parse(person.extend({ email: z.email().max(200), password }), req.body)), ok));
  app.patch("/admins/:id", async (req) => (await admin.changeAdmin(await adminOf(req, "super"), idOf(req), parse(person.extend({ active: z.boolean(), password }).partial(), req.body)), ok));
  app.get("/audit", async (req) => (await adminOf(req, "super"), admin.auditRows(req.lang, parse(page, req.query).page)));
}
