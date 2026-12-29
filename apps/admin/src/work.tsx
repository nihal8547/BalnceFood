"use client";
import type { AdminComplaint, AdminCustomerRow, AdminOfferRow, AdminOrderRow, AdminShopDetail, AdminShopRow, AdminToday, OrderStatus, PayoutRow, ShopStatus } from "@daraj/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Btn, call, Check, Chips, F, In, KV, Load, Ltr, Pager, Search, Tag, useApp, useAsk, useData } from "./state";

const TONE: Record<string, "ok" | "bad" | "wait" | ""> = { approved: "ok", live: "ok", ready: "ok", picked_up: "ok", sent: "ok", pending: "wait", needs_info: "wait", open_complaint: "wait", check_iban: "wait", scheduled: "", paused: "bad", rejected: "bad", refunded: "bad" };
const can = (me: { role: string; permissions: string[] } | null, p: string) => me?.role === "super_admin" || !!me?.permissions.includes(p);

export function Today() {
  const { t, money, me } = useApp();
  const q = useData<AdminToday>("today");
  const Bars = ({ list }: { list: { label: string; n: number }[] }) => { const top = Math.max(1, ...list.map((x) => x.n)); return <div className="bars">{list.map((x, i) => <div key={i} className={`bar ${x.n === top && x.n ? "top" : ""}`}><b>{x.n}</b><i style={{ height: `${(x.n / top) * 72}%` }} /><span className="small muted">{x.label}</span></div>)}</div>; };
  return <Load q={q}>{(d) => {
    const best = d.perStep.indexOf(Math.max(...d.perStep));
    const sold = d.perStep.some(Boolean);
    const todo: [string, number, string, string][] = [["complaints", d.attention.complaints, t.complaints, t.waited(d.attention.oldestComplaintHours)], ["shops", d.attention.newShops, t.shops, t.toReview], ["payouts", d.attention.payouts, t.payouts, t.toSend]];
    return <>
      <div className="top"><h1>{t.today}</h1><span className="muted">{d.dateLabel}</span></div>
      <section className="card stats">{[[String(d.boxes), t.boxesSold], [money(d.food), t.foodSold], [money(d.income), t.income], [`${d.soldPct}%`, t.soldPct], [String(d.activeShops), t.activeShops]].map(([a, b]) => <div className="stat" key={b}><b>{a}</b><span className="muted small">{b}</span></div>)}</section>
      <div className="two">
        <section className="card"><h2>{t.stepQ}</h2><p className="muted small">{sold ? t.stepBest(best + 1) : t.stepNone}</p><Bars list={d.perStep.map((n, i) => ({ label: t.step(i + 1), n }))} /></section>
        <section className="card"><h2>{t.attention}</h2>{todo.filter(([k]) => can(me, k)).map(([k, n, a, b], i) => <div className="col" key={k}>{i ? <hr /> : null}<Link href={`/${k}`} className="row" style={{ textDecoration: "none", color: "inherit", gap: 18 }}><b style={{ fontSize: 26, color: "var(--plum)", minWidth: 34 }}>{n}</b><span className="col tight grow"><span className="bold">{a}</span><span className="muted small">{b}</span></span></Link></div>)}</section>
      </div>
      <section className="card"><h2>{t.week}</h2><Bars list={d.week.map((w) => ({ label: w.label, n: w.boxes }))} /></section>
    </>;
  }}</Load>;
}

function ShopPanel({ id, changed }: { id: string; changed: () => void }) {
  const { t, money, run, me } = useApp();
  const q = useData<AdminShopDetail>(`shops/${id}`);
  const { ask, ui } = useAsk();
  const [f, setF] = useState<{ nameEn: string; nameAr: string; commissionPct: string; visit: string } | null>(null);
  const s = q.data?.id === id ? q.data : undefined;
  useEffect(() => { if (s) setF({ nameEn: s.nameEn, nameAr: s.nameAr, commissionPct: s.commissionPct === null ? "" : String(s.commissionPct), visit: "" }); }, [s]);
  const patch = (b: object) => run(async () => { await call("PATCH", `shops/${id}`, b); await q.reload(); changed(); }, t.saved);
  if (!s || !f) return <Load q={{ ...q, data: undefined }}>{() => null}</Load>;
  const askNote = (status: ShopStatus, title: string) => ask({ title, note: t.noteShop, must: true, danger: status !== "needs_info", go: (note) => patch({ status, note }) });
  return (
    <section className="card">
      <div className="row between"><h2>{s.name}</h2><Tag k={TONE[s.status]}>{t.st[s.status]}</Tag></div>
      {s.photoId ? <img className="photo" src={`/api/files/${s.photoId}`} alt={t.photo} /> : <div className="photo">{t.noPhoto}</div>}
      <div className="col" style={{ gap: 0 }}><Check on={s.licenceOk} set={(v) => patch({ licenceOk: v })}>{t.licOk}</Check><Check on={s.ibanOk} set={(v) => patch({ ibanOk: v })}>{t.ibanOk}</Check><Check on={s.visitDone} set={(v) => patch({ visitDone: v })}>{t.visitDone}{s.visitLabel ? <span className="muted"> · {s.visitLabel}</span> : null}</Check></div>
      <div className="row">
        {["pending", "needs_info", "rejected"].includes(s.status) ? <Btn onClick={() => patch({ status: "approved" })}>{t.approve}</Btn> : null}
        {["pending", "needs_info"].includes(s.status) ? <><Btn kind="line" onClick={() => askNote("needs_info", t.ask)}>{t.ask}</Btn><Btn kind="danger" onClick={() => askNote("rejected", t.reject)}>{t.reject}</Btn></> : null}
        {s.status === "approved" ? <Btn kind="danger" onClick={() => askNote("paused", t.pause)}>{t.pause}</Btn> : null}
        {s.status === "paused" ? <Btn onClick={() => patch({ status: "approved" })}>{t.reopen}</Btn> : null}
        {can(me, "complaints") && s.status === "approved" ? <Btn kind="line" onClick={() => run(() => call("POST", `shops/${id}/reopen-offers`, {}), t.saved)}>{t.reopenOffers}</Btn> : null}
        <a className="btn line" href={`tel:${s.phone.replace(/\s/g, "")}`}>{t.callShop}</a>
      </div>
      {s.reviewNote ? <div className="card lilac small">{s.reviewNote}</div> : null}
      <hr />
      <KV k={t.owner} v={s.ownerName ?? "—"} /><KV k={t.phone} v={<Ltr>{s.ownerPhone}</Ltr>} /><KV k={t.cr} v={<Ltr>{s.crNumber}</Ltr>} /><KV k={t.lic} v={<Ltr>{s.licenceNumber}</Ltr>} /><KV k={t.iban} v={<Ltr>{s.iban}</Ltr>} /><KV k={t.address} v={`${s.address}, ${s.area}`} /><KV k={t.sales} v={t.salesV(s.sales.orders, money(s.sales.food))} />
      <a className="small" href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=17/${s.lat}/${s.lng}`} target="_blank" rel="noreferrer">{t.map}</a>
      <hr />
      <div className="grid"><F label={t.nameEn}><In v={f.nameEn} set={(nameEn) => setF({ ...f, nameEn })} maxLength={60} /></F><F label={t.nameAr}><In v={f.nameAr} set={(nameAr) => setF({ ...f, nameAr })} maxLength={60} /></F><F label={t.commission}><In ltr type="number" min={0} v={f.commissionPct} set={(commissionPct) => setF({ ...f, commissionPct })} /></F><F label={t.visitAt}><In ltr type="datetime-local" v={f.visit} set={(visit) => setF({ ...f, visit })} /></F></div>
      <Btn kind="line" onClick={() => patch({ nameEn: f.nameEn, nameAr: f.nameAr, commissionPct: f.commissionPct === "" ? null : Number(f.commissionPct), ...(f.visit ? { visitAt: new Date(f.visit).toISOString() } : {}) })}>{t.save}</Btn>
      {ui}
    </section>
  );
}
export function Shops() {
  const { t } = useApp();
  const [s, setS] = useState<ShopStatus | "all">("all");
  const [find, setFind] = useState("");
  const [id, setId] = useState<string | null>(null);
  const q = useData<AdminShopRow[]>(`shops?q=${encodeURIComponent(find)}${s === "all" ? "" : `&status=${s}`}`);
  const open = id ?? q.data?.[0]?.id;
  return <>
    <div className="top"><h1>{t.shops}</h1><Search hint={t.search} onSearch={setFind} /></div>
    <Chips on={s} pick={setS} list={[["all", t.all], ["pending", t.st.pending], ["needs_info", t.st.needs_info], ["approved", t.st.approved], ["paused", t.st.paused], ["rejected", t.st.rejected]]} />
    <Load q={q}>{(l) => l.length ? <div className="two"><div className="table"><table><thead><tr><th>{t.shop}</th><th>{t.location}</th><th>{t.licence}</th><th>{t.rating}</th><th>{t.status}</th></tr></thead><tbody>{l.map((x) => <tr key={x.id} className={`pick ${open === x.id ? "on" : ""}`} onClick={() => setId(x.id)}><td><button className="link">{x.name}</button></td><td>{x.area}</td><td>{x.licenceOk ? t.valid : t.toCheck}</td><td>{x.rating?.toFixed(1) ?? "–"}</td><td><Tag k={TONE[x.status]}>{t.st[x.status]}</Tag></td></tr>)}</tbody></table></div>{open ? <ShopPanel key={open} id={open} changed={q.reload} /> : null}</div> : <div className="empty">{t.none}</div>}</Load>
  </>;
}

export function Offers() {
  const { t, money, run } = useApp();
  const [scope, setScope] = useState<"live" | "past">("live");
  const q = useData<AdminOfferRow[]>(`offers?scope=${scope}`);
  const { ask, ui } = useAsk();
  const set = (id: string, status: string) => run(async () => { await call("PATCH", `offers/${id}`, { status }); await q.reload(); }, t.saved);
  return <>
    <div className="top"><h1>{t.offers}</h1><Chips on={scope} pick={setScope} list={[["live", t.live], ["past", t.past]]} /></div>
    <Load q={q}>{(l) => l.length ? <div className="table"><table><thead><tr><th>{t.offer}</th><th>{t.shop}</th><th>{t.price}</th><th>{t.steps}</th><th>{t.left}</th><th>{t.ends}</th><th>{t.status}</th><th /></tr></thead><tbody>{l.map((o) => <tr key={o.id}><td className="bold">{o.title}</td><td>{o.shop}</td><td className="bold">{money(o.price)}</td><td className="muted"><Ltr>{o.steps.map((p) => p / 100).join(" → ")}</Ltr></td><td>{o.left} / {o.total}</td><td>{o.endsLabel}</td><td><Tag k={TONE[o.state]}>{t.os[o.state]}</Tag></td><td><div className="row">{["live", "scheduled"].includes(o.state) ? <Btn kind="line mini" onClick={() => set(o.id, "paused")}>{t.pauseOffer}</Btn> : null}{o.state === "paused" ? <Btn kind="line mini" onClick={() => set(o.id, "live")}>{t.resume}</Btn> : null}{o.state !== "ended" && scope === "live" ? <Btn kind="danger mini" onClick={() => ask({ title: t.endAsk, danger: true, go: () => set(o.id, "ended") })}>{t.endOffer}</Btn> : null}</div></td></tr>)}</tbody></table></div> : <div className="empty">{t.none}</div>}</Load>{ui}
  </>;
}

export function Orders() {
  const { t, money, run } = useApp();
  const [find, setFind] = useState("");
  const [s, setS] = useState<OrderStatus | "all">("all");
  const [page, setPage] = useState(0);
  const q = useData<{ rows: AdminOrderRow[]; more: boolean }>(`orders?page=${page}&q=${encodeURIComponent(find)}${s === "all" ? "" : `&status=${s}`}`);
  const { ask, ui } = useAsk();
  return <>
    <div className="top"><h1>{t.orders}</h1><Search hint={t.searchOrders} onSearch={(v) => { setFind(v); setPage(0); }} /></div>
    <Chips on={s} pick={(k) => { setS(k); setPage(0); }} list={[["all", t.all], ...(["paid", "picked_up", "no_show", "refunded"] as const).map((k) => [k, t.or[k]] as [OrderStatus, string])]} />
    <Load q={q}>{(d) => d.rows.length ? <div className="table"><table><thead><tr><th>{t.code}</th><th>{t.customer}</th><th>{t.shop}</th><th>{t.offer}</th><th>{t.total}</th><th>{t.date}</th><th>{t.status}</th><th /></tr></thead><tbody>{d.rows.map((o) => <tr key={o.id}><td className="bold"><Ltr>{o.code ?? "–"}</Ltr></td><td><div className="bold">{o.customer}</div><div className="muted small"><Ltr>{o.phone}</Ltr></div></td><td>{o.shop}</td><td>{o.title} × {o.qty}</td><td className="bold">{money(o.total)}</td><td>{o.dateLabel}</td><td><Tag k={TONE[o.status]}>{t.or[o.status]}</Tag></td><td>{["paid", "picked_up", "no_show"].includes(o.status) ? <Btn kind="danger mini" onClick={() => ask({ title: t.refundAsk(money(o.total)), note: t.reason, must: true, danger: true, go: (note) => run(async () => { await call("POST", `orders/${o.id}/refund`, { note }); await q.reload(); }, t.saved) })}>{t.refund}</Btn> : null}</td></tr>)}</tbody></table></div> : <div className="empty">{t.none}</div>}</Load>
    <Pager page={page} set={setPage} more={!!q.data?.more} />{ui}
  </>;
}

export function Complaints() {
  const { t, money, run } = useApp();
  const [scope, setScope] = useState<"open" | "closed">("open");
  const [id, setId] = useState<string | null>(null);
  const q = useData<AdminComplaint[]>(`complaints?scope=${scope}`);
  const { ask, ui } = useAsk();
  const end = (c: AdminComplaint, action: "refund" | "reject") => ask({ title: action === "refund" ? t.refundAsk(money(c.total)) : t.rejectC, note: t.noteCustomer, must: action === "reject", danger: action === "reject", go: (note) => run(async () => { await call("POST", `complaints/${c.id}/resolve`, { action, note }); setId(null); await q.reload(); }, t.saved) });
  return <>
    <div className="top"><h1>{t.complaints}</h1><Chips on={scope} pick={(k) => { setScope(k); setId(null); }} list={[["open", t.open], ["closed", t.closed]]} /></div>
    <Load q={q}>{(l) => { const c = l.find((x) => x.id === id) ?? l[0]; return c ? <div className="two" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.6fr)" }}>
      <div className="col" style={{ gap: 10 }}>{l.map((x) => <button key={x.id} className={`item ${x.id === c.id ? "on" : ""}`} onClick={() => setId(x.id)}><span className="row between"><span className="bold">{t.rs[x.reason]}</span><span className={`small bold ${x.ageMinutes > 720 && x.status === "open" ? "red" : "muted"}`}>{x.ageLabel}</span></span><span className="muted small">{x.customer} · {x.shop} · {money(x.total)}</span></button>)}</div>
      <section className="card"><div className="row between"><h2>{t.rs[c.reason]}</h2>{c.foodSafety ? <Tag k="bad">{t.foodSafety}</Tag> : null}</div>
        <div className="grid">{c.photoId ? <img className="photo" src={`/api/files/${c.photoId}`} alt={t.complaintPhoto} /> : <div className="photo">{t.noPhoto}</div>}<div className="col" style={{ gap: 6 }}><KV k={t.order} v={<Ltr>{c.orderCode}</Ltr>} /><KV k={t.customer} v={c.customer} /><KV k={t.phone} v={<Ltr>{c.customerPhone}</Ltr>} /><KV k={t.shop} v={c.shop} /><KV k={t.made} v={c.madeLabel} /><KV k={t.picked} v={c.pickedLabel ?? "–"} /></div></div>
        <hr />{c.text ? <p style={{ fontSize: 17 }}>“{c.text}”</p> : null}
        {c.foodSafety && c.status === "open" ? <div className="card lilac">{t.safety}</div> : null}
        {c.status === "open" ? <div className="row"><Btn onClick={() => end(c, "refund")}>{t.refundN(money(c.total))}</Btn><a className="btn line" href={`tel:${c.shopPhone.replace(/\s/g, "")}`}>{t.callShop}</a><Btn kind="danger" onClick={() => end(c, "reject")}>{t.rejectC}</Btn></div> : <p><Tag k={c.status === "refunded" ? "ok" : "bad"}>{t.cs[c.status]}</Tag> <span className="muted">{c.resolvedLabel} {c.resolution}</span></p>}
        {c.foodSafety && c.shopPaused ? <Btn kind="line" onClick={() => run(async () => { await call("POST", `shops/${c.shopId}/reopen-offers`, {}); await q.reload(); }, t.saved)}>{t.reopenOffers}</Btn> : null}
      </section></div> : <div className="empty">{t.none}</div>; }}</Load>{ui}
  </>;
}

export function Payouts() {
  const { t, money, run } = useApp();
  const [scope, setScope] = useState<"due" | "today" | "sent">("due");
  const q = useData<PayoutRow[]>(`payouts?scope=${scope}`);
  const { ask, ui } = useAsk();
  return <>
    <div className="top"><h1>{t.payouts}</h1><Chips on={scope} pick={setScope} list={[["due", t.due], ["today", t.todayRun], ["sent", t.sent]]} /></div>
    <Load q={q}>{(l) => {
      const sum = (k: "boxes" | "food" | "commission" | "adjustment" | "net") => l.reduce((a, p) => a + p[k], 0);
      const ready = l.filter((p) => p.status === "ready" && p.id);
      return <>
        <div className="row between"><div><div style={{ fontSize: 38, fontWeight: 800 }}>{money(sum("net"))}</div><div className="muted">{t.nShops(new Set(l.map((p) => p.shopId)).size)}</div></div><div className="row"><a className="btn line" href={`/api/payouts.csv?scope=${scope}`} download>{t.download}</a>{scope === "due" ? <Btn disabled={!ready.length} onClick={() => ask({ title: t.markAsk(ready.length, money(ready.reduce((a, p) => a + p.net, 0))), text: t.markNote, go: () => run(async () => { await call("POST", "payouts/sent", { ids: ready.map((p) => p.id) }); await q.reload(); }, t.saved) })}>{t.markSent}</Btn> : null}</div></div>
        {l.length ? <div className="table"><table><thead><tr><th>{t.shop}</th><th>{t.day}</th><th>{t.boxes}</th><th>{t.foodSold}</th><th>{t.comm}</th><th>{t.adjust}</th><th>{t.toShop}</th><th>{t.iban}</th><th>{t.status}</th></tr></thead><tbody>{l.map((p) => <tr key={p.id ?? p.shopId}><td className="bold">{p.shop}</td><td>{p.dayLabel}</td><td>{p.boxes}</td><td>{money(p.food)}</td><td>{money(p.commission)}</td><td>{p.adjustment ? money(p.adjustment) : "–"}</td><td className="bold">{money(p.net)}</td><td className="small"><Ltr>{p.iban}</Ltr></td><td><Tag k={TONE[p.status]}>{t.ps[p.status]}</Tag>{p.sentLabel ? <div className="muted small">{p.sentLabel}</div> : null}</td></tr>)}</tbody><tfoot><tr><td>{t.total}</td><td /><td>{sum("boxes")}</td><td>{money(sum("food"))}</td><td>{money(sum("commission"))}</td><td /><td>{money(sum("net"))}</td><td /><td /></tr></tfoot></table></div> : <div className="empty">{t.none}</div>}
      </>;
    }}</Load>{ui}
  </>;
}

export function Customers() {
  const { t, money, run } = useApp();
  const [find, setFind] = useState("");
  const [page, setPage] = useState(0);
  const q = useData<{ rows: AdminCustomerRow[]; more: boolean }>(`customers?page=${page}&q=${encodeURIComponent(find)}`);
  const { ask, ui } = useAsk();
  const set = (id: string, blocked: boolean) => run(async () => { await call("PATCH", `customers/${id}`, { blocked }); await q.reload(); }, t.saved);
  return <>
    <div className="top"><h1>{t.customers}</h1><Search hint={t.searchCustomers} onSearch={(v) => { setFind(v); setPage(0); }} /></div>
    <Load q={q}>{(d) => d.rows.length ? <div className="table"><table><thead><tr><th>{t.name}</th><th>{t.phone}</th><th>{t.nOrders}</th><th>{t.spent}</th><th>{t.joined}</th><th /><th /></tr></thead><tbody>{d.rows.map((c) => <tr key={c.id}><td className="bold">{c.name ?? "—"}</td><td><Ltr>{c.phone}</Ltr></td><td>{c.orders}</td><td>{money(c.spent)}</td><td>{c.joinedLabel}</td><td>{c.blocked ? <Tag k="bad">{t.blocked}</Tag> : c.isShop ? <Tag>{t.isShop}</Tag> : null}</td><td>{c.blocked ? <Btn kind="line mini" onClick={() => set(c.id, false)}>{t.unblock}</Btn> : <Btn kind="danger mini" onClick={() => ask({ title: t.blockAsk, danger: true, go: () => set(c.id, true) })}>{t.block}</Btn>}</td></tr>)}</tbody></table></div> : <div className="empty">{t.none}</div>}</Load>
    <Pager page={page} set={setPage} more={!!q.data?.more} />{ui}
  </>;
}
