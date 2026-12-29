import type { ShopOfferView } from "@daraj/shared";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Btn, C, Card, Col, Guard, Header, KeyVal, Line, Row, Screen, Sheet, Stepper, Steps, T, useCountdown, useData } from "../../../src/ui";
import { StateTag } from "../(tabs)/index";

export default function Live() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, duration, fail } = useApp();
  const q = useData<ShopOfferView>(`/my-shop/offers/${id}`, 20);
  const left = useCountdown(q.data?.next?.inSec, q.at, () => setTimeout(() => void q.reload(), 1500));
  const [ask, setAsk] = useState(false);
  const o = q.data;
  const act = async (b: object) => { try { q.setData(await api.patch<ShopOfferView>(`/my-shop/offers/${id}`, b)); } catch (e) { fail(e); await q.reload(); } };
  if (!o) return <Screen><Header /><Guard q={q}>{() => null}</Guard></Screen>;
  const over = o.state === "ended";
  return (
    <Screen refresh={q.reload}>
      <Header title={o.title} right={<StateTag state={o.state} />} />
      <Card><Row><T s={14} w={600} c={C.muted} flex>{t.rightNow}</T><T s={14} w={600} c={C.plum}>{o.held ? t.priceHeld : o.next && left !== null ? t.nextIn(money(o.next.price), duration(left)) : ""}</T></Row><Steps steps={o.steps} nowLabel={t.now} under={o.soldPerStep.map((n) => (n ? t.soldN(n) : null))} /></Card>
      <Card><Row><Col flex><T s={23} w={700}>{t.left(o.left)}</T><T s={14} c={C.muted}>{t.soldInShop}</T></Col>{over ? null : <Stepper value="" minusLabel={t.less} plusLabel={t.more} onMinus={() => void act({ stock: -1 })} onPlus={() => void act({ stock: 1 })} minusOff={o.left < 1} />}</Row></Card>
      <Card><KeyVal k={t.foodSold} v={money(o.foodSold)} /><KeyVal k={t.commission(o.commissionPct)} v={money(-o.commission)} /><Line /><KeyVal strong k={t.youGet} v={money(o.net)} /></Card>
      {over ? null : <><Btn kind="outline" label={o.held ? t.releasePrice : t.holdPrice} onPress={() => act({ hold: !o.held })} /><Btn kind="danger" label={t.endOffer} onPress={() => setAsk(true)} /></>}
      <Sheet open={ask} onClose={() => setAsk(false)} title={t.endAsk} text={t.endText}><Btn kind="danger" label={t.endOffer} onPress={async () => { await act({ end: true }); setAsk(false); }} /><Btn kind="outline" label={t.cancel} onPress={() => setAsk(false)} /></Sheet>
    </Screen>
  );
}
