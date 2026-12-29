"use client";
import type { AdminMe, ApiError, Lang, Market } from "@daraj/shared";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ar, en, type Dict } from "./i18n";

export type Who = AdminMe & { market: Market; appName: string; testPayments: boolean; testOtp: boolean };
export class ApiFail extends Error { constructor(readonly status: number, message: string, readonly details?: unknown) { super(message); } }
export async function call<T = { ok: true }>(method: string, path: string, body?: object): Promise<T> {
  const r = await fetch(`/api/${path}`, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const data = await r.json().catch(() => null);
  if (r.ok) return data as T;
  const e = data as (ApiError & { details?: { field: string; message: string }[] }) | null;
  const more = Array.isArray(e?.details) ? e.details.map((d) => `${d.field}: ${d.message}`).join(", ") : "";
  throw new ApiFail(r.status, [e?.message ?? `Error ${r.status}`, more].filter(Boolean).join(" "), e?.details);
}
type State = { lang: Lang; t: Dict; me: Who | null; setMe(m: Who | null): void; setLang(l: Lang): void; money(n: number): string; toast(m: string, bad?: boolean): void; run(f: () => Promise<unknown>, ok?: string): Promise<boolean> };
const Ctx = createContext<State | null>(null);
export const useApp = () => useContext(Ctx)!;

export function Provider({ first, children }: { first: Lang; children: ReactNode }) {
  const router = useRouter();
  const [lang, setL] = useState<Lang>(first);
  const [me, setMe] = useState<Who | null>(null);
  const [note, setNote] = useState<{ m: string; bad?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((m: string, bad?: boolean) => { clearTimeout(timer.current); setNote({ m, bad }); timer.current = setTimeout(() => setNote(null), bad ? 7000 : 3500); }, []);
  const value = useMemo<State>(() => ({
    lang, t: lang === "ar" ? ar : en, me, setMe, toast,
    setLang(l) { document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=strict`; document.documentElement.lang = l; document.documentElement.dir = l === "ar" ? "rtl" : "ltr"; setL(l); },
    money(n) {
      const s = `${n < 0 ? "−" : ""}`, v = (Math.abs(n) / 100).toLocaleString("en-US", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 });
      return lang === "ar" ? `${s}${v} ${me?.market.symbolAr ?? ""}` : `${s}${me?.market.symbolEn ?? ""} ${v}`;
    },
    async run(f, ok) {
      try { await f(); if (ok) toast(ok); return true; } catch (e) { if (e instanceof ApiFail && e.status === 401) router.replace("/login"); toast(e instanceof ApiFail ? e.message : (lang === "ar" ? ar : en).offline, true); return false; }
    },
  }), [lang, me, toast, router]);
  return <Ctx.Provider value={value}>{children}<div aria-live="polite">{note ? <div className={`toast ${note.bad ? "bad" : ""}`}>{note.m}</div> : null}</div></Ctx.Provider>;
}

export function useData<R>(path: string | null) {
  const { lang } = useApp();
  const router = useRouter();
  const [s, set] = useState<{ data?: R; error?: string; key?: string }>({});
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    try { const data = await call<R>("GET", path); if (n === seq.current) set({ data, key: path }); } catch (e) {
      if (e instanceof ApiFail && e.status === 401) router.replace("/login");
      if (n === seq.current) set((o) => ({ ...o, error: e instanceof ApiFail ? e.message : "offline", key: path }));
    }
  }, [path, router]);
  useEffect(() => { void reload(); }, [reload, lang]);
  return { data: s.data, error: s.error, stale: s.key !== path, reload };
}
export function Load<R>({ q, children }: { q: { data?: R; error?: string; reload: () => void }; children: (d: R) => ReactNode }) {
  const { t } = useApp();
  if (q.data !== undefined) return <>{children(q.data)}</>;
  return <div className="empty">{q.error ? <><p>{q.error}</p><br /><button className="btn line" onClick={q.reload}>{t.retry}</button></> : t.loading}</div>;
}

export function Btn({ onClick, kind = "", children, disabled, type = "button" }: { onClick?: () => unknown; kind?: string; children: ReactNode; disabled?: boolean; type?: "button" | "submit" }) {
  const [busy, set] = useState(false);
  return <button type={type} className={`btn ${kind}`} disabled={disabled || busy} onClick={async () => { const r = onClick?.(); if (r instanceof Promise) { set(true); await r.finally(() => set(false)); } }}>{children}</button>;
}
export const Chips = <K extends string>({ list, on, pick }: { list: [K, string][]; on: K; pick: (k: K) => void }) => <div className="row">{list.map(([k, l]) => <button key={k} className={`chip ${on === k ? "on" : ""}`} aria-pressed={on === k} onClick={() => pick(k)}>{l}</button>)}</div>;
export function Dialog({ title, text, onClose, children }: { title: string; text?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={onClose} onCancel={onClose}><div className="col"><h2>{title}</h2>{text ? <p className="muted">{text}</p> : null}{children}</div></dialog>;
}
/** Asks before a step that is hard to undo. `note` also asks for a reason. */
export function useAsk() {
  const { t } = useApp();
  const [a, set] = useState<{ title: string; text?: string; note?: string; must?: boolean; danger?: boolean; go: (note: string) => Promise<unknown> } | null>(null);
  const [note, setNote] = useState("");
  const close = () => { set(null); setNote(""); };
  const ui = a ? <Dialog title={a.title} text={a.text} onClose={close}><form className="col" onSubmit={(e: FormEvent) => e.preventDefault()}>{a.note ? <label className="f">{t.note}<textarea className="in" autoFocus value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /><small>{a.note}</small></label> : null}<div className="row"><Btn kind={a.danger ? "danger" : ""} disabled={a.must && note.trim().length < 3} onClick={async () => { await a.go(note.trim()); close(); }}>{t.confirm}</Btn><Btn kind="line" onClick={close}>{t.cancel}</Btn></div></form></Dialog> : null;
  return { ask: set, ui };
}
export const F = ({ label, help, children }: { label: string; help?: string; children: ReactNode }) => <label className="f">{label}{children}{help ? <small>{help}</small> : null}</label>;
export const In = ({ v, set, ltr, ...p }: { v: string | number; set: (v: string) => void; ltr?: boolean; type?: string; placeholder?: string; required?: boolean; maxLength?: number; autoComplete?: string; min?: number; step?: string; minLength?: number; disabled?: boolean }) => <input className={`in ${ltr ? "ltr" : ""}`} value={v} onChange={(e) => set(e.target.value)} {...p} />;
export const Check = ({ on, set, children, disabled }: { on: boolean; set: (v: boolean) => void; children: ReactNode; disabled?: boolean }) => <label className="check"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>;
export const Tag = ({ k, children }: { k?: "ok" | "bad" | "wait" | ""; children: ReactNode }) => <span className={`tag ${k ?? ""}`}>{children}</span>;
export const KV = ({ k, v }: { k: string; v: ReactNode }) => <div className="kv"><span className="muted">{k}</span><b>{v}</b></div>;
export const Ltr = ({ children }: { children: ReactNode }) => <span className="ltr">{children}</span>;
export function Pager({ page, set, more }: { page: number; set: (n: number) => void; more: boolean }) {
  const { t } = useApp();
  return page || more ? <div className="row"><Btn kind="line mini" disabled={!page} onClick={() => set(page - 1)}>{t.back}</Btn><span className="muted">{page + 1}</span><Btn kind="line mini" disabled={!more} onClick={() => set(page + 1)}>{t.more}</Btn></div> : null;
}
export function Search({ onSearch, hint }: { onSearch: (q: string) => void; hint: string }) {
  const [v, set] = useState("");
  const f = useRef(onSearch);
  f.current = onSearch;
  useEffect(() => { const i = setTimeout(() => f.current(v.trim()), 350); return () => clearTimeout(i); }, [v]);
  return <input className="in" style={{ width: 300 }} type="search" aria-label={hint} placeholder={hint} value={v} maxLength={60} onChange={(e) => set(e.target.value)} />;
}
