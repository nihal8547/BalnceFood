import type { AppConfig, AuthTokens, Lang, Market, Me } from "@daraj/shared";
import { MARKETS } from "@daraj/shared";
import Constants from "expo-constants";
import { getLocales } from "expo-localization";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiFail } from "./api";
import { forgetPhone } from "./push";
import { ar, en, type Dict } from "./i18n";
import { store } from "./store";

type Demo = "customer" | "shop" | null;
type State = {
  ready: boolean; lang: Lang; langChosen: boolean; t: Dict; rtl: boolean; config: AppConfig | null; market: Market; appName: string; me: Me | null; demo: Demo;
  setLang(l: Lang): Promise<void>; loadConfig(): Promise<AppConfig | null>; loadMe(): Promise<Me | null>; setMe(m: Me): void; signIn(t: AuthTokens): Promise<Me | null>; signOut(): Promise<void>;
  startDemo(as: "customer" | "shop"): Promise<void>; setServer(url: string): Promise<boolean>;
  money(n: number): string; plainMoney(n: number): string; duration(sec: number): string; toast(msg: string): void; toastMsg: string | null; fail(e: unknown): void;
};
const Ctx = createContext<State | null>(null);
export const useApp = () => useContext(Ctx)!;

const BUILT_IN = ((Constants.expoConfig?.extra?.apiUrl as string | undefined) || process.env.EXPO_PUBLIC_API_URL) ?? "";

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [lang, setL] = useState<Lang>("en");
  const [langChosen, setChosen] = useState(false);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [demo, setDemo] = useState<Demo>(null);
  const [toastMsg, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = lang === "ar" ? ar : en;

  const useLang = (l: Lang) => {
    const w = l === "ar" ? ar : en;
    api.setLang(l, { offline: w.offline, noServer: w.noServer });
    setL(l);
  };
  const loadConfig = useCallback(async () => {
    const c = await api.get<AppConfig>("/config").catch(() => null);
    if (c) setConfig(c);
    return c;
  }, []);
  const loadMe = useCallback(async () => {
    if (!api.signedIn() && !api.isDemo()) return null;
    const m = await api.get<Me>("/me").catch(() => null);
    if (m) setMe(m);
    return m;
  }, []);

  useEffect(() => {
    api.onSignedOut(() => { forgetPhone(); setMe(null); });
    (async () => {
      const [saved, server] = await Promise.all([store.get("lang"), store.get("server"), api.load()]);
      useLang(saved === "ar" || saved === "en" ? saved : getLocales()[0]?.languageCode === "ar" ? "ar" : "en");
      setChosen(!!saved);
      api.setBase(server || BUILT_IN);
      if (api.base()) await Promise.all([loadConfig(), loadMe()]);
      setReady(true);
    })();
  }, [loadConfig, loadMe]);

  const toast = useCallback((m: string) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(m);
    timer.current = setTimeout(() => setToast(null), 3_500);
  }, []);

  const market = config?.market ?? MARKETS.QA!;
  const value = useMemo<State>(() => {
    const num = (n: number) => { const [a = "0", b] = (Math.abs(n) / 100).toFixed(n % 100 ? 2 : 0).split("."); return `${n < 0 ? "−" : ""}${a.replace(/\B(?=(\d{3})+$)/g, ",")}${b ? `.${b}` : ""}`; };
    return {
      ready, lang, langChosen, t, rtl: lang === "ar", config, market, appName: config?.appName ?? (lang === "ar" ? "درج" : "Daraj"), me, demo, toastMsg, toast, setMe, loadConfig, loadMe,
      async setLang(l) {
        useLang(l);
        setChosen(true);
        await store.set("lang", l);
        await Promise.all([loadConfig(), api.signedIn() || demo ? api.patch<Me>("/me", { lang: l }).then(setMe).catch(() => null) : null]);
      },
      async signIn(tk) {
        await api.setTokens(tk);
        return loadMe();
      },
      async signOut() {
        await api.signOut();
        forgetPhone();
        if (demo) { api.setDemo(null); setDemo(null); await api.load(); setConfig(null); void loadConfig(); }
        setMe(null);
      },
      async startDemo(as) {
        api.setDemo(as);
        setDemo(as);
        const [c, m] = await Promise.all([api.get<AppConfig>("/config"), api.get<Me>("/me")]);
        setConfig(c);
        setMe(m);
      },
      async setServer(url) {
        const old = api.base();
        api.setBase(url);
        const c = await loadConfig();
        if (!c) { api.setBase(old); return false; }
        await store.set("server", api.base());
        await api.setTokens(null);
        setMe(null);
        return true;
      },
      plainMoney: num,
      money: (n) => (lang === "ar" ? `${num(n)} ${market.symbolAr}` : `${n < 0 ? "−" : ""}${market.symbolEn} ${num(Math.abs(n))}`),
      duration(sec) {
        const m = Math.max(1, Math.ceil(sec / 60));
        const h = Math.floor(m / 60);
        return h ? `${t.hours(h)}${m % 60 ? `${t.hAnd}${t.minutes(m % 60)}` : ""}` : t.minutes(m);
      },
      fail: (e) => toast(e instanceof ApiFail ? e.message : t.noServer),
    };
  }, [ready, lang, langChosen, t, config, market, me, demo, toastMsg, toast, loadConfig, loadMe]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

