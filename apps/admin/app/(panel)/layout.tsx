"use client";
import { ICONS, LOGO_PATH, type Permission } from "@daraj/shared";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { call, useApp, type Who } from "../../src/state";

type Key = keyof typeof ICONS;
const WORK: [Permission | "today", Key][] = [["today", "home"], ["shops", "shop"], ["offers", "bag"], ["orders", "doc"], ["complaints", "help"], ["payouts", "wallet"], ["customers", "user"]];
const SUPER: [string, Key][] = [["whatsapp", "phone"], ["push", "bell"], ["settings", "filter"], ["areas", "pin"], ["admins", "user"], ["audit", "clock"]];
export default function Panel({ children }: { children: ReactNode }) {
  const { me, setMe, t, lang, setLang, run } = useApp();
  const path = usePathname().split("/")[1];
  const r = useRouter();
  useEffect(() => { void run(async () => setMe(await call<Who>("GET", "me"))); }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (me?.mustChangePassword && path !== "password") r.replace("/password"); }, [me, path, r]);
  if (!me || (me.mustChangePassword && path !== "password")) return <div className="empty" style={{ background: "none", paddingTop: 200 }}>{t.loading}</div>;
  const boss = me.role === "super_admin";
  const Item = ({ k, icon }: { k: string; icon: Key }) => <Link className={`nav ${path === k ? "on" : ""}`} aria-current={path === k ? "page" : undefined} href={`/${k}`}><Svg n={icon} />{t[k as "today"] as string}</Link>;
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand"><svg width="26" height="26" viewBox="0 0 40 40" aria-hidden><path d={LOGO_PATH} fill="#FFC72C" /></svg>{t.admin(me.appName)}</div>
        {me.mustChangePassword ? null : <>
          {WORK.filter(([k]) => k === "today" || boss || me.permissions.includes(k)).map(([k, i]) => <Item key={k} k={k} icon={i} />)}
          {boss ? <><div className="nav-head">{t.superAdmin}</div>{SUPER.map(([k, i]) => <Item key={k} k={k} icon={i} />)}</> : null}
        </>}
        <div style={{ flex: 1, minHeight: 16 }} />
        <button className="nav" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{t.other}</button>
        <Item k="password" icon="lock" />
        <button className="nav" onClick={() => run(async () => { await call("POST", "auth/logout"); setMe(null); r.replace("/login"); })}><Svg n="x" />{t.logout}</button>
      </nav>
      <main className="main">{me.testOtp || me.testPayments ? <div className="row"><span className="tag wait">{t.testMode}</span></div> : null}{children}</main>
    </div>
  );
}
const Svg = ({ n }: { n: Key }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}><path d={ICONS[n]} /></svg>;
