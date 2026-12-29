import type { AlertPrefs, Me } from "@daraj/shared";
import { Fragment } from "react";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { C, Card, Header, Line, Screen, T, ToggleRow } from "../src/ui";

export default function Alerts() {
  const { t, me, setMe, fail, lang } = useApp();
  if (!me) return null;
  const set = async (k: keyof AlertPrefs, v: boolean) => {
    setMe({ ...me, alerts: { ...me.alerts, [k]: v } });
    try { setMe(await api.patch<Me>("/me", { alerts: { [k]: v } })); } catch (e) { setMe(me); fail(e); }
  };
  const saved = t.aSaved(me.savedShopCount);
  const rows: [keyof AlertPrefs, string, string][] = [["priceReached", t.aPrice[0]!, t.aPrice[1]!], ["savedShops", saved[0]!, saved[1]!], ["pickupEnding", t.aPickup[0]!, t.aPickup[1]!], ["nearby", t.aNear, t.within(lang === "ar" ? `${me.radiusM / 1000} كم` : `${me.radiusM / 1000} km`)], ["promos", t.aPromos[0]!, t.aPromos[1]!]];
  return (
    <Screen><Header title={t.alerts} /><T c={C.muted}>{t.alertsText}</T>
      <Card gap={14}>{rows.map(([k, a, b], i) => <Fragment key={k}>{i ? <Line /> : null}<ToggleRow title={a} sub={b} on={me.alerts[k]} onChange={(v) => void set(k, v)} /></Fragment>)}</Card>
      <Card><ToggleRow title={t.aQuiet[0]!} sub={t.aQuiet[1]!} on={me.alerts.quietNight} onChange={(v) => void set("quietNight", v)} /></Card>
    </Screen>
  );
}
