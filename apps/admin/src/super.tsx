"use client";
import { PERMISSIONS, type AdminRole, type AdminUserRow, type AuditRow, type GeneralSettings, type Market, type OtpLogRow, type OtpSettings, type PayMethod, type PhoneCountry, type Permission, type PricingSettings, type PushSettings, type PushStats, type PushTestResult } from "@daraj/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, call, Check, Dialog, F, In, Load, Ltr, Pager, Tag, useApp, useAsk, useData, type Who } from "./state";

export function Password() {
  const { t, me, setMe, run } = useApp();
  const r = useRouter();
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const differ = !!f.again && f.next !== f.again;
  return <><h1>{t.password}</h1><form className="card" style={{ maxWidth: 460 }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await call("POST", "me/password", { current: f.current, next: f.next }); setMe(await call<Who>("GET", "me")); r.replace("/today"); }, t.passSaved); }}>
    {me?.mustChangePassword ? <p className="bold">{t.mustChange}</p> : null}
    <F label={t.current}><In ltr type="password" autoComplete="current-password" required v={f.current} set={(current) => setF({ ...f, current })} /></F><F label={t.next}><In ltr type="password" autoComplete="new-password" required minLength={10} v={f.next} set={(next) => setF({ ...f, next })} /></F><F label={t.again}><In ltr type="password" autoComplete="new-password" required v={f.again} set={(again) => setF({ ...f, again })} /></F>
    {differ ? <p className="err">{t.notSame}</p> : null}<Btn type="submit" disabled={differ || f.next.length < 10}>{t.save}</Btn></form></>;
}

export function Whatsapp() {
  const { t, run, me } = useApp();
  const q = useData<OtpSettings>("settings/otp");
  const log = useData<OtpLogRow[]>("settings/otp/log");
  const [f, setF] = useState<OtpSettings | null>(null);
  const [key, setKey] = useState("");
  const [to, setTo] = useState("");
  const [res, setRes] = useState<{ ok: boolean; detail: string; ms?: number } | null>(null);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  if (!f) return <Load q={q}>{() => null}</Load>;
  const set = (x: Partial<OtpSettings>) => setF({ ...f, ...x });
  const save = () => run(async () => { const { apiKeySet: _a, apiKeyHint: _b, ...b } = f; await call("PUT", "settings/otp", { ...b, ...(key ? { apiKey: key } : {}) }); setKey(""); await q.reload(); }, t.saved);
  return <>
    <div className="top"><h1>{t.whatsapp}</h1><Tag k={f.enabled && !f.testMode ? "ok" : "wait"}>{f.enabled && !f.testMode ? t.waLive : t.waOff}</Tag></div>
    <p className="muted">{t.waIntro}</p>
    <div className="two">
      <section className="card">
        <Check on={f.enabled} set={(enabled) => set({ enabled })}>{t.waOn}</Check><Check on={f.testMode} set={(testMode) => set({ testMode })}>{t.waTest}</Check><hr />
        <F label={t.baseUrl}><In ltr v={f.baseUrl} set={(baseUrl) => set({ baseUrl })} placeholder="https://api.webbea.qa" /></F>
        <F label={t.apiKey} help={f.apiKeySet ? t.keySet(f.apiKeyHint) : t.keyNone}><In ltr type="password" autoComplete="off" v={key} set={setKey} /></F>
        <hr /><h3>{t.advanced}</h3>
        <div className="grid">
          <F label={t.method}><select className="in" value={f.method} onChange={(e) => set({ method: e.target.value as "POST" })}><option>POST</option><option>GET</option></select></F>
          <F label={t.path}><In ltr v={f.path} set={(path) => set({ path })} /></F>
          <F label={t.authT}><select className="in" value={f.auth} onChange={(e) => set({ auth: e.target.value as "bearer" })}>{(["bearer", "header", "query", "none"] as const).map((a) => <option key={a} value={a}>{t.authV[a]}</option>)}</select></F>
          {f.auth === "header" || f.auth === "query" ? <F label={t.authName}><In ltr v={f.authName} set={(authName) => set({ authName })} placeholder={f.auth === "header" ? "x-api-key" : "api_key"} /></F> : null}
          <F label={t.format}><select className="in" value={f.contentType} onChange={(e) => set({ contentType: e.target.value as "json" })}><option value="json">JSON</option><option value="form">Form</option></select></F>
          <F label={t.phoneF}><select className="in" value={f.phoneFormat} onChange={(e) => set({ phoneFormat: e.target.value as "plus" })}><option value="plus">{t.plus}</option><option value="digits">{t.digits}</option></select></F>
        </div>
        <F label={t.body} help={t.bodyHelp}><textarea className="in code" rows={7} spellCheck={false} value={f.body} onChange={(e) => set({ body: e.target.value })} /></F>
        <div className="grid"><F label={t.okField}><In ltr v={f.successField} set={(successField) => set({ successField })} placeholder="status" /></F><F label={t.okValue}><In ltr v={f.successValue} set={(successValue) => set({ successValue })} placeholder="success" /></F></div>
        <F label={t.msgEn} help={t.msgHelp}><textarea className="in" dir="ltr" value={f.messageEn} onChange={(e) => set({ messageEn: e.target.value })} /></F>
        <F label={t.msgAr} help={t.msgHelp}><textarea className="in" dir="rtl" value={f.messageAr} onChange={(e) => set({ messageAr: e.target.value })} /></F>
        <Btn onClick={save}>{t.save}</Btn>
      </section>
      <div className="col">
        <section className="card"><h2>{t.sendTest}</h2><F label={t.testTo}><In ltr type="tel" v={to} set={setTo} placeholder={`+${me!.market.dial} ${me!.market.phoneExample}`} /></F><Btn kind="yellow" disabled={to.replace(/\D/g, "").length < 6} onClick={() => run(async () => { setRes(null); setRes(await call("POST", "settings/otp/test", { phone: to })); await log.reload(); })}>{t.sendTest}</Btn>{res ? <div role="status"><p className={`bold ${res.ok ? "green" : "red"}`}>{res.ok ? t.testOk : t.testBad}</p><p className="small muted" style={{ overflowWrap: "anywhere" }}><Ltr>{res.detail}</Ltr></p></div> : null}</section>
        <section className="card"><h2>{t.log}</h2><Load q={log}>{(l) => l.length ? <div className="col" style={{ gap: 10 }}>{l.slice(0, 20).map((r) => <div key={r.id} className="col tight"><div className="row between"><Ltr>{r.phone}</Ltr><Tag k={r.status === "sent" ? "ok" : "bad"}>{r.status === "sent" ? t.sent : t.testBad}</Tag></div><span className="small muted" style={{ overflowWrap: "anywhere" }}>{r.timeLabel} · {r.ms} ms · <Ltr>{r.detail}</Ltr></span></div>)}</div> : <p className="muted">{t.none}</p>}</Load></section>
      </div>
    </div>
  </>;
}

const METHODS: Record<PayMethod, string> = { apple_pay: "Apple Pay", mada: "mada", naps: "QPay, Himyan", benefit: "Benefit", upi: "UPI", card: "Visa, Mastercard" };
type All = { general: GeneralSettings; market: Market; pricing: PricingSettings; presets: Record<string, Market>; signin: { countries: string[] }; allCountries: PhoneCountry[] };
export function Settings() {
  const { t, run, lang, me, setMe } = useApp();
  const q = useData<All>("settings");
  const [f, setF] = useState<All | null>(null);
  const [find, setFind] = useState("");
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  if (!f) return <Load q={q}>{() => null}</Load>;
  const { general: g, market: m, pricing: p } = f;
  const G = (x: Partial<GeneralSettings>) => setF({ ...f, general: { ...g, ...x } });
  const M = (x: Partial<Market>) => setF({ ...f, market: { ...m, ...x } });
  const P = (x: Partial<PricingSettings>) => setF({ ...f, pricing: { ...p, ...x } });
  const save = (k: "general" | "market" | "pricing" | "signin") => run(async () => { await call("PUT", `settings/${k}`, f[k]); await q.reload(); setMe(await call<Who>("GET", "me")); }, t.saved);
  const long = (k: "termsEn" | "termsAr" | "privacyEn" | "privacyAr", label: string) => <F label={label}><textarea className="in" rows={6} dir={k.endsWith("Ar") ? "rtl" : "ltr"} value={g[k]} onChange={(e) => G({ [k]: e.target.value })} /></F>;
  const num = (k: keyof PricingSettings, label: string, scale = 1) => <F label={label}><In ltr type="number" min={0} step={scale > 1 ? "0.5" : "1"} v={p[k] / scale} set={(v) => P({ [k]: Math.round(Number(v) * scale) })} /></F>;
  const str = (k: "country" | "countryEn" | "countryAr" | "currency" | "symbolEn" | "symbolAr" | "dial" | "phoneExample" | "timezone", label: string) => <F label={label}><In v={m[k]} set={(v) => M({ [k]: v })} /></F>;
  return <>
    <h1>{t.settings}</h1>
    <section className="card"><h2>{t.general}</h2><div className="grid"><F label={t.appEn}><In v={g.appNameEn} set={(appNameEn) => G({ appNameEn })} maxLength={40} /></F><F label={t.appAr}><In v={g.appNameAr} set={(appNameAr) => G({ appNameAr })} maxLength={40} /></F><F label={t.supPhone}><In ltr v={g.supportPhone} set={(supportPhone) => G({ supportPhone })} maxLength={20} /></F><F label={t.supWa}><In ltr v={g.supportWhatsapp} set={(supportWhatsapp) => G({ supportWhatsapp })} maxLength={20} /></F></div>
      <Check on={g.maintenance} set={(maintenance) => G({ maintenance })}>{t.maint}</Check><div className="grid">{long("termsEn", t.termsEn)}{long("termsAr", t.termsAr)}{long("privacyEn", t.privEn)}{long("privacyAr", t.privAr)}</div><div><Btn onClick={() => save("general")}>{t.save}</Btn></div></section>
    <section className="card"><h2>{t.market}</h2><p className="muted">{t.marketWarn}</p><div className="row"><span className="bold">{t.preset}</span>{Object.values(f.presets).map((x) => <button key={x.country} className={`chip ${m.country === x.country ? "on" : ""}`} onClick={() => setF({ ...f, market: x })}>{lang === "ar" ? x.countryAr : x.countryEn}</button>)}</div>
      <div className="grid">{str("country", t.country)}{str("countryEn", t.cEn)}{str("countryAr", t.cAr)}{str("currency", t.cur)}{str("symbolEn", t.sEn)}{str("symbolAr", t.sAr)}{str("dial", t.dial)}<F label={t.pd}><In ltr type="number" v={m.phoneDigits} set={(v) => M({ phoneDigits: Number(v) })} /></F>{str("phoneExample", t.pe)}{str("timezone", t.tz)}</div>
      <h3>{t.pay}</h3><div className="row">{(Object.keys(METHODS) as PayMethod[]).map((k) => <Check key={k} on={m.payMethods.includes(k)} set={(on) => M({ payMethods: on ? [...m.payMethods, k] : m.payMethods.filter((x) => x !== k) })}>{METHODS[k]}</Check>)}</div><div><Btn onClick={() => save("market")}>{t.save}</Btn></div></section>
    <section className="card"><div className="row between"><h2>{t.signin}</h2><span className="muted">{t.signinN(f.signin.countries.length)}</span></div><p className="muted">{t.signinText}</p>
      <F label={t.search}><In v={find} set={setFind} maxLength={40} /></F>
      <div className="countries">{f.allCountries.filter((c) => !find.trim() || c.name.toLowerCase().includes(find.trim().toLowerCase()) || c.dial.startsWith(find.trim().replace(/^\+/, ""))).map((c) => <Check key={c.code} on={c.code === m.country || f.signin.countries.includes(c.code)} disabled={c.code === m.country} set={(on) => setF({ ...f, signin: { countries: on ? [...f.signin.countries, c.code] : f.signin.countries.filter((x) => x !== c.code) } })}>{c.name} <Ltr>+{c.dial}</Ltr></Check>)}</div>
      <div><Btn disabled={!f.signin.countries.length} onClick={() => save("signin")}>{t.save}</Btn></div></section>
    <section className="card"><h2>{t.pricing}</h2><p className="muted">{t.pricingNote}</p><div className="grid">{num("commissionPct", t.comPct)}{num("platformFee", `${t.fee} (${lang === "ar" ? me?.market.symbolAr : me?.market.symbolEn})`, 100)}{num("stepMinutes", t.stepMin)}{num("stepCount", t.stepCount)}{num("holdMinutes", t.hold)}{num("lastBuyMinutes", t.lastBuy)}</div><div><Btn onClick={() => save("pricing")}>{t.save}</Btn></div></section>
  </>;
}

type Area = { id: string; nameEn: string; nameAr: string; cityEn: string; cityAr: string; lat: number; lng: number; active: boolean };
export function Areas() {
  const { t, run } = useApp();
  const q = useData<Area[]>("areas");
  const [f, setF] = useState<(Omit<Area, "id" | "lat" | "lng"> & { id?: string; lat: string; lng: string }) | null>(null);
  const { ask, ui } = useAsk();
  return <>
    <div className="top"><h1>{t.areas}</h1><Btn onClick={() => setF({ nameEn: "", nameAr: "", cityEn: q.data?.[0]?.cityEn ?? "", cityAr: q.data?.[0]?.cityAr ?? "", lat: "", lng: "", active: true })}>{t.add}</Btn></div>
    <Load q={q}>{(l) => l.length ? <div className="table"><table><thead><tr><th>{t.nameEn}</th><th>{t.nameAr}</th><th>{t.city}</th><th>{t.location}</th><th>{t.status}</th><th /></tr></thead><tbody>{l.map((a) => <tr key={a.id}><td className="bold">{a.nameEn}</td><td className="bold">{a.nameAr}</td><td>{a.cityEn} · {a.cityAr}</td><td className="muted"><Ltr>{a.lat}, {a.lng}</Ltr></td><td><Tag k={a.active ? "ok" : ""}>{a.active ? t.active : t.no}</Tag></td><td><div className="row"><Btn kind="line mini" onClick={() => setF({ ...a, lat: String(a.lat), lng: String(a.lng) })}>{t.edit}</Btn><Btn kind="danger mini" onClick={() => ask({ title: t.areaAsk, danger: true, go: () => run(async () => { await call("DELETE", `areas/${a.id}`); await q.reload(); }, t.saved) })}>{t.remove}</Btn></div></td></tr>)}</tbody></table></div> : <div className="empty">{t.none}</div>}</Load>
    {f ? <Dialog title={f.id ? t.edit : t.add} onClose={() => setF(null)}><div className="grid"><F label={t.nameEn}><In v={f.nameEn} set={(nameEn) => setF({ ...f, nameEn })} /></F><F label={t.nameAr}><In v={f.nameAr} set={(nameAr) => setF({ ...f, nameAr })} /></F><F label={t.cityEn}><In v={f.cityEn} set={(cityEn) => setF({ ...f, cityEn })} /></F><F label={t.cityAr}><In v={f.cityAr} set={(cityAr) => setF({ ...f, cityAr })} /></F><F label={t.lat}><In ltr v={f.lat} set={(lat) => setF({ ...f, lat })} /></F><F label={t.lng}><In ltr v={f.lng} set={(lng) => setF({ ...f, lng })} /></F></div><Check on={f.active} set={(active) => setF({ ...f, active })}>{t.active}</Check><div className="row"><Btn disabled={!f.nameEn || !f.nameAr || !f.lat || !f.lng} onClick={async () => { const { id, lat, lng, nameEn, nameAr, cityEn, cityAr, active } = f; if (await run(() => call(id ? "PUT" : "POST", id ? `areas/${id}` : "areas", { nameEn, nameAr, cityEn, cityAr, active, lat: Number(lat), lng: Number(lng) }), t.saved)) { setF(null); await q.reload(); } }}>{t.save}</Btn><Btn kind="line" onClick={() => setF(null)}>{t.cancel}</Btn></div></Dialog> : null}{ui}
  </>;
}

export function Admins() {
  const { t, run, me } = useApp();
  const q = useData<AdminUserRow[]>("admins");
  const [f, setF] = useState<{ id?: string; name: string; email: string; role: AdminRole; permissions: Permission[]; active: boolean; password: string } | null>(null);
  return <>
    <div className="top"><h1>{t.admins}</h1><Btn onClick={() => setF({ name: "", email: "", role: "admin", permissions: [...PERMISSIONS], active: true, password: "" })}>{t.newAdmin}</Btn></div>
    <Load q={q}>{(l) => <div className="table"><table><thead><tr><th>{t.name}</th><th>{t.role}</th><th>{t.perms}</th><th>{t.lastLogin}</th><th>{t.status}</th><th /></tr></thead><tbody>{l.map((a) => <tr key={a.id}><td><div className="bold">{a.name}</div><div className="small muted"><Ltr>{a.email}</Ltr></div></td><td>{t.rl[a.role]}</td><td className="small wrap">{a.role === "super_admin" ? t.all : a.permissions.map((p) => t[p]).join(" · ")}</td><td>{a.lastLoginLabel ?? t.never}</td><td><Tag k={a.active ? "ok" : "bad"}>{a.active ? t.active : t.blocked}</Tag></td><td><Btn kind="line mini" onClick={() => setF({ ...a, password: "" })}>{t.edit}</Btn></td></tr>)}</tbody></table></div>}</Load>
    {f ? <Dialog title={f.id ? t.edit : t.newAdmin} onClose={() => setF(null)}>
      <F label={t.name}><In v={f.name} set={(name) => setF({ ...f, name })} /></F>{f.id ? null : <F label={t.email}><In ltr type="email" v={f.email} set={(email) => setF({ ...f, email })} /></F>}
      <F label={t.role}><select className="in" disabled={f.id === me?.id} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AdminRole })}><option value="admin">{t.rl.admin}</option><option value="super_admin">{t.rl.super_admin}</option></select></F>
      {f.role === "admin" ? <div><h3>{t.perms}</h3>{PERMISSIONS.map((p) => <Check key={p} on={f.permissions.includes(p)} set={(on) => setF({ ...f, permissions: on ? [...f.permissions, p] : f.permissions.filter((x) => x !== p) })}>{t[p]}</Check>)}</div> : null}
      <F label={f.id ? t.resetPass : t.firstPass}><In ltr type="password" autoComplete="new-password" v={f.password} set={(password) => setF({ ...f, password })} /></F>
      {f.id && f.id !== me?.id ? <Check on={f.active} set={(active) => setF({ ...f, active })}>{t.active}</Check> : null}
      <div className="row"><Btn disabled={f.name.trim().length < 2 || (!f.id && (!f.email || f.password.length < 10)) || (!!f.password && f.password.length < 10)} onClick={async () => { const { id, email, password, active, name, role, permissions } = f; const own = id === me?.id; const b = id ? { name, ...(own ? {} : { role, permissions, active }), ...(password ? { password } : {}) } : { name, role, permissions, email, password }; if (await run(() => call(id ? "PATCH" : "POST", id ? `admins/${id}` : "admins", b), t.saved)) { setF(null); await q.reload(); } }}>{t.save}</Btn><Btn kind="line" onClick={() => setF(null)}>{t.cancel}</Btn></div>
    </Dialog> : null}
  </>;
}

export function Audit() {
  const { t } = useApp();
  const [page, setPage] = useState(0);
  const q = useData<{ rows: AuditRow[]; more: boolean }>(`audit?page=${page}`);
  return <><h1>{t.audit}</h1><Load q={q}>{(d) => d.rows.length ? <div className="table"><table><thead><tr><th>{t.when}</th><th>{t.who}</th><th>{t.action}</th><th>{t.target}</th><th>{t.details}</th></tr></thead><tbody>{d.rows.map((r) => <tr key={r.id}><td className="small">{r.timeLabel}</td><td className="bold">{r.admin}</td><td>{t.did[r.action] ?? <Ltr><code>{r.action}</code></Ltr>}</td><td><bdi>{/^\+\d+$/.test(r.target) ? <Ltr>{r.target}</Ltr> : r.target}</bdi></td><td className="small muted wrap">{/^\+\d+$/.test(r.detail) ? <Ltr>{r.detail}</Ltr> : r.detail}</td></tr>)}</tbody></table></div> : <div className="empty">{t.none}</div>}</Load><Pager page={page} set={setPage} more={!!q.data?.more} /></>;
}

/** Picks a key file and hands over its text. The file itself is never kept in the browser. */
function KeyFile({ label, help, accept, name, set }: { label: string; help: string; accept: string; name: string; set: (text: string, name: string) => void }) {
  const { t, toast } = useApp();
  return <F label={label} help={name ? t.keyPicked(name) : help}><input className="in" type="file" accept={accept} onChange={async (e) => { const x = e.target.files?.[0]; if (!x) return set("", ""); if (x.size > 10_000) { e.target.value = ""; return toast(t.keyBig, true); } set(await x.text(), x.name); }} /></F>;
}
export function Push() {
  const { t, run, me } = useApp();
  const q = useData<PushSettings>("settings/push");
  const st = useData<PushStats>("settings/push/stats");
  const { ask, ui } = useAsk();
  const [f, setF] = useState<PushSettings | null>(null);
  const [round, setRound] = useState(0);
  const [google, setGoogle] = useState(["", ""]);
  const [apple, setApple] = useState(["", ""]);
  const [to, setTo] = useState("");
  const [res, setRes] = useState<PushTestResult[] | null>(null);
  const NEWS = { titleEn: "", titleAr: "", bodyEn: "", bodyAr: "" };
  const [n, setN] = useState(NEWS);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  if (!f) return <Load q={q}>{() => null}</Load>;
  const set = (x: Partial<PushSettings>) => setF({ ...f, ...x });
  const save = () => run(async () => {
    await call("PUT", "settings/push", { enabled: f.enabled, apnsKeyId: f.apnsKeyId, apnsTeamId: f.apnsTeamId, apnsBundleId: f.apnsBundleId, apnsSandbox: f.apnsSandbox, ...(google[0] && { fcmJson: google[0] }), ...(apple[0] && { apnsKey: apple[0] }) });
    setGoogle(["", ""]); setApple(["", ""]); setRound(round + 1);
    await Promise.all([q.reload(), st.reload()]);
  }, t.saved);
  const saved = q.data!;
  const live = saved.enabled && (saved.fcmReady || saved.apnsReady);
  const state = (ok: boolean) => <Tag k={ok ? "ok" : "wait"}>{ok ? t.keyReady : t.keyMissing}</Tag>;
  return <>
    <div className="top"><h1>{t.push}</h1><Tag k={live ? "ok" : "wait"}>{live ? t.pushLive : t.pushIdle}</Tag></div>
    <p className="muted">{t.pushIntro}</p>
    <Load q={st}>{(s) => <><section className="card stats">{([[t.phonesAndroid, s.android], [t.phonesIos, s.ios], [t.sent7, s.sent], [t.failed7, s.failed]] as [string, number][]).map(([k, v]) => <div key={k} className="stat"><b>{v}</b><span className="muted small">{k}</span></div>)}</section>{s.lastError ? <p className="small red" style={{ overflowWrap: "anywhere" }}>{t.lastError}: <Ltr>{s.lastError}</Ltr></p> : null}</>}</Load>
    <div className="two">
      <section className="card" key={round}>
        <Check on={f.enabled} set={(enabled) => set({ enabled })}>{t.pushOn}</Check><hr />
        <div className="row between"><h2>Android</h2>{state(saved.fcmReady)}</div>
        <KeyFile label={t.fcmFile} help={saved.fcmReady ? t.fcmSaved(saved.fcmProject) : t.fcmHelp} accept=".json,application/json" name={google[1]!} set={(a, b) => setGoogle([a, b])} />
        <hr /><div className="row between"><h2>iPhone</h2>{state(saved.apnsReady)}</div>
        <KeyFile label={t.apnsFile} help={saved.apnsReady ? t.apnsSaved : t.apnsHelp} accept=".p8" name={apple[1]!} set={(a, b) => setApple([a, b])} />
        <div className="grid"><F label="Key ID"><In ltr maxLength={10} v={f.apnsKeyId} set={(v) => set({ apnsKeyId: v.trim().toUpperCase() })} /></F><F label="Team ID"><In ltr maxLength={10} v={f.apnsTeamId} set={(v) => set({ apnsTeamId: v.trim().toUpperCase() })} /></F></div>
        <F label={t.bundleId}><In ltr v={f.apnsBundleId} set={(v) => set({ apnsBundleId: v.trim() })} /></F>
        <Check on={f.apnsSandbox} set={(apnsSandbox) => set({ apnsSandbox })}>{t.sandbox}</Check>
        <Btn onClick={save}>{t.save}</Btn>
      </section>
      <div className="col">
        <section className="card"><h2>{t.pushTest}</h2><p className="muted">{t.pushTestText}</p><F label={t.pushTo}><In ltr type="tel" v={to} set={setTo} placeholder={`+${me!.market.dial} ${me!.market.phoneExample}`} /></F><Btn kind="yellow" disabled={to.replace(/\D/g, "").length < 6} onClick={() => run(async () => { setRes(null); setRes(await call("POST", "settings/push/test", { phone: to })); await st.reload(); })}>{t.pushTest}</Btn>
          {res ? <div role="status" className="col tight">{res.map((x, i) => <div key={i}><p className={`bold ${x.ok ? "green" : "red"}`}>{x.platform === "ios" ? "iPhone" : "Android"}: {x.ok ? t.sent : t.testBad}</p>{x.detail ? <p className="small muted" style={{ overflowWrap: "anywhere" }}><Ltr>{x.detail}</Ltr></p> : null}</div>)}</div> : null}</section>
        <section className="card"><h2>{t.news}</h2><p className="muted">{t.newsText(st.data?.promoPeople ?? 0)}</p>
          <F label={t.newsTitleEn}><In v={n.titleEn} maxLength={60} set={(titleEn) => setN({ ...n, titleEn })} /></F><F label={t.newsBodyEn}><textarea className="in" dir="ltr" maxLength={160} value={n.bodyEn} onChange={(e) => setN({ ...n, bodyEn: e.target.value })} /></F>
          <F label={t.newsTitleAr}><input className="in" dir="rtl" maxLength={60} value={n.titleAr} onChange={(e) => setN({ ...n, titleAr: e.target.value })} /></F><F label={t.newsBodyAr}><textarea className="in" dir="rtl" maxLength={160} value={n.bodyAr} onChange={(e) => setN({ ...n, bodyAr: e.target.value })} /></F>
          <Btn disabled={!live || Object.values(n).some((x) => x.trim().length < 3)} onClick={() => ask({ title: t.newsAsk, text: t.newsAskText(st.data?.promoPeople ?? 0), go: () => run(async () => { await call("POST", "push/send", n); setN(NEWS); await st.reload(); }, t.newsSent) })}>{t.newsSend}</Btn>{live ? null : <p className="small muted">{t.newsNeed}</p>}</section>
      </div>
    </div>{ui}
  </>;
}
