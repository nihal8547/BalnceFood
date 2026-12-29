"use client";
import { LOGO_PATH } from "@daraj/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiFail, Btn, call, F, In, useApp } from "../../src/state";

export default function Login() {
  const { t, lang, setLang, setMe } = useApp();
  const r = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="login"><form className="card" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try { await call("POST", "auth/login", { email, password }); setMe(null); r.replace("/today"); } catch (x) { setErr(x instanceof ApiFail ? x.message : t.offline); setBusy(false); }
    }}>
      <div className="row between"><svg width="40" height="40" viewBox="0 0 40 40" aria-hidden><path d={LOGO_PATH} fill="#5B1A54" /></svg><button type="button" className="btn line mini" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{t.other}</button></div>
      <h1>{t.signIn}</h1>
      <F label={t.email}><In ltr type="email" autoComplete="username" required v={email} set={setEmail} /></F>
      <F label={t.pass}><In ltr type="password" autoComplete="current-password" required v={password} set={setPass} /></F>
      {err ? <p className="err" role="alert">{err}</p> : null}
      <Btn type="submit" disabled={busy}>{t.signIn}</Btn>
    </form></main>
  );
}
