import type { MyShop, ShopToday } from "@daraj/shared";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Btn, C, Card, Col, Guard, Icon, NavRow, Row, Screen, Sheet, Steps, T, Tag, Toggle, useData } from "../../../src/ui";

export function StateTag({ state }: { state: "scheduled" | "live" | "sold_out" | "paused" | "ended" }) {
  const { t } = useApp();
  return <Tag label={{ live: t.liveTag, scheduled: t.soonTag, sold_out: t.soldOutTag, paused: t.pausedTag, ended: t.endedTag }[state]} color={state === "live" ? C.green : C.muted} />;
}
export default function Today() {
  const { t, money, me, fail } = useApp();
  const r = useRouter();
  const q = useData<ShopToday>("/my-shop/today", 30);
  const [ask, setAsk] = useState(false);
  if (me?.shop && !me.shop.isOwner) return <Redirect href="/shop/orders" />;
  if (me?.shop && me.shop.status !== "approved") return <Redirect href="/shop/pending" />;
  return (
    <Screen tabs refresh={q.reload}>
      <Guard q={q}>{(d) => <>
        <Row><Col flex><T s={18} w={700} heading>{d.shop.name}</T><T s={14} c={C.muted}>{d.dateLabel}</T></Col><T s={14} w={600} c={d.shop.isOpen ? C.green : C.muted}>{d.shop.isOpen ? t.open : t.closed}</T>
          <Toggle label={t.isOpen} on={d.shop.isOpen} onChange={async (on) => { q.setData({ ...d, shop: { ...d.shop, isOpen: on } }); await api.patch<MyShop>("/my-shop", { isOpen: on }).catch(fail); await q.reload(); }} /></Row>
        <Card tone="ink" gap={2} style={{ padding: 20 }}><T c={C.onDark}>{t.youEarn}</T><T s={40} w={800} c={C.yellow}>{money(d.netToday)}</T><T s={14} c={C.onDark}>{t.soldAfter(d.boxesToday)}</T></Card>
        {d.offers.map((o) => (
          <Pressable key={o.id} accessibilityRole="button" onPress={() => r.push(`/shop/offer/${o.id}`)}><Card>
            <Row><T s={17} w={700} flex>{o.title}</T><StateTag state={o.state} /></Row><Steps steps={o.steps} h={[100, 42]} nowLabel={t.now} />
            <Row><T w={600} flex>{t.soldOf(o.sold, o.qtyTotal)}</T><T w={600} c={C.plum}>{t.manage}</T><Icon name="chevron" size={18} /></Row>
          </Card></Pressable>
        ))}
        {d.toPickUp ? <Card style={{ paddingVertical: 8 }}><NavRow icon="bag" title={t.toCome(d.toPickUp)} sub={d.pickupUntilLabel ? t.untilT(d.pickupUntilLabel) : undefined} onPress={() => r.navigate("/shop/orders")} /></Card> : null}
        <Btn kind="yellow" icon="plus" label={t.postNew} onPress={() => r.push("/shop/new")} />
        {d.canRepeat ? <Btn kind="outline" icon="refresh" label={t.repeat} onPress={() => setAsk(true)} /> : null}
      </>}</Guard>
      <Sheet open={ask} onClose={() => setAsk(false)} title={t.repeatAsk} text={t.repeatText}><Btn label={t.repeat} onPress={async () => { setAsk(false); const { id } = await api.post<{ id: string }>("/my-shop/offers/repeat"); r.push(`/shop/offer/${id}`); }} /><Btn kind="outline" label={t.cancel} onPress={() => setAsk(false)} /></Sheet>
    </Screen>
  );
}
