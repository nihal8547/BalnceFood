import type { OfferDetail, OrderView } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { api } from "../../src/api";
import { useApp } from "../../src/app-state";
import { askPush, sampleNotice } from "../../src/push";
import { Btn, C, Card, Col, FoodTile, Guard, Header, Icon, Pick, Row, Screen, T, useBack, useData } from "../../src/ui";

export default function PriceAlert() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, toast, demo } = useApp();
  const r = useRouter();
  const back = useBack();
  const q = useData<OfferDetail>(`/offers/${id}`);
  const [choice, setChoice] = useState<"price" | "last_one" | null>(null);
  const o = q.data;
  if (!o) return <Screen><Header title={t.alertTitle} /><Guard q={q}>{() => null}</Guard></Screen>;
  const kind = choice ?? o.alert?.kind ?? (o.next ? "price" : "last_one");
  return (
    <Screen footer={<><Btn label={t.setAlert} onPress={async () => { await api.put(`/offers/${o.id}/alert`, { kind }); toast(t.alertSet); back(); void askPush().then(() => demo && sampleNotice(kind === "price" && o.next ? { title: t.alertMsgPrice(o.title, money(o.next.price), o.shop.name), body: o.shop.name, link: `/offer/${o.id}` } : { title: t.alertMsgOne(o.title, o.shop.name), body: o.shop.name, link: `/offer/${o.id}` }, 6)); }} /><Btn kind="ghost" disabled={o.state !== "live"} label={t.noBuy(money(o.price))} onPress={async () => { const x = await api.post<OrderView>("/orders", { offerId: o.id, qty: 1 }); r.replace(`/order/${x.id}/pay`); }} /></>}>
      <Header title={t.alertTitle} />
      <Row><FoodTile icon={o.icon} /><Col flex><T s={17} w={600}>{o.title}</T><T s={14} c={C.muted}>{t.nowAt(o.shop.name, money(o.price))}</T></Col></Row>
      {o.next ? <Pick on={kind === "price"} onPress={() => setChoice("price")} title={t.alertPrice(o.next.label)} sub={o.next.last ? t.alertPriceLast : t.alertPriceNext} left={<T s={20} w={700} style={{ minWidth: 76 }}>{money(o.next.price)}</T>} /> : null}
      <Pick on={kind === "last_one"} onPress={() => setChoice("last_one")} title={t.alertOne} sub={t.alertOneText} left={<T s={20} w={700} style={{ minWidth: 76 }}>{t.left(1)}</T>} />
      <Card gap={8}><Row gap={10}><Icon name="bell" /><T w={600}>{t.alertSays}</T></Row><T>{kind === "price" && o.next ? t.alertMsgPrice(o.title, money(o.next.price), o.shop.name) : t.alertMsgOne(o.title, o.shop.name)}</T></Card>
      <T s={14} c={C.muted}>{t.alertNote}</T>
    </Screen>
  );
}
