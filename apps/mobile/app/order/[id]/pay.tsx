import type { OrderView, PayMethod } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { api, ApiFail } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Badge, Btn, C, Card, Chip, Col, Empty, FoodTile, Guard, Header, Icon, KeyVal, Line, mmss, Pick, Row, Screen, Stepper, T, useCountdown, useData } from "../../../src/ui";

export default function Pay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, config, fail } = useApp();
  const r = useRouter();
  const q = useData<OrderView>(`/orders/${id}`);
  const left = useCountdown(q.data?.holdSecondsLeft, q.at);
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [failed, setFailed] = useState(false);
  const [decline, setDecline] = useState(false);
  const o = q.data;
  if (!o) return <Screen><Header title={t.confirmOrder} /><Guard q={q}>{() => null}</Guard></Screen>;
  if (o.status !== "held" || left === 0) {
    if (o.status !== "held" && o.code) return <Screen><Header /><Empty icon="check" title={t.confirmed}><Btn label={t.showCode} onPress={() => r.replace(`/order/${o.id}`)} style={{ minWidth: 200 }} /></Empty></Screen>;
    return <Screen><Header /><Empty icon="clock" title={t.holdOver} text={t.holdOverText}><Btn label={t.backToOffer} onPress={() => (r.canGoBack() ? r.back() : r.replace(`/offer/${o.offer.id}`))} style={{ minWidth: 200 }} /></Empty></Screen>;
  }
  const chosen = method ?? o.payMethods[0]!;
  const pay = async (simulateFailure: boolean) => {
    try {
      await api.post<OrderView>(`/orders/${o.id}/pay`, { method: chosen, simulateFailure });
      r.replace(`/order/${o.id}/done`);
    } catch (e) {
      if (!(e instanceof ApiFail)) throw e;
      if (e.code === "payment_failed") { setDecline(false); setFailed(true); } else fail(e);
      await q.reload();
    }
  };
  const Lock = ({ text }: { text: string }) => <Card tone="yellow"><Row><Icon name="lock" color={C.ink} /><T w={600} flex>{text}</T></Row></Card>;
  const leave = async () => { await api.post(`/orders/${o.id}/cancel`).catch(() => null); if (r.canGoBack()) r.back(); else r.replace("/home"); };
  if (failed) {
    return (
      <Screen gap={18} footer={<><Btn label={t.retry} onPress={() => pay(false)} /><Btn kind="outline" label={t.otherWay} onPress={() => setFailed(false)} /></>}>
        <Header onBack={() => setFailed(false)} /><Badge icon="x" bg="#F7DEDA" color={C.red} alone />
        <T s={28} w={800} heading>{t.failedTitle}</T><T s={16} c={C.muted}>{t.failedText}</T><Lock text={t.holding(o.offer.title, mmss(left ?? 0))} />
      </Screen>
    );
  }
  const setQty = async (qty: number) => { try { q.setData(await api.patch<OrderView>(`/orders/${o.id}`, { qty })); } catch (e) { fail(e); await q.reload(); } };
  return (
    <Screen footer={<><Btn label={t.pay(money(o.total))} onPress={() => pay(decline)} />{config?.testPayments ? <Row style={{ justifyContent: "center" }} wrap><T s={13} c={C.muted}>{t.testPay}</T><Chip label={t.testFail} on={decline} onPress={() => setDecline(!decline)} /></Row> : null}</>}>
      <Header title={t.confirmOrder} onBack={() => void leave()} />
      <Lock text={t.locked(money(o.unitPrice), mmss(left ?? 0))} />
      <Card>
        <Row><FoodTile icon={o.offer.icon} /><Col flex><T s={17} w={600}>{o.offer.title}</T><T s={14} c={C.muted}>{o.shop.name}</T></Col></Row>
        <Row><T w={600} flex>{t.qty}</T><Stepper value={String(o.qty)} onMinus={() => void setQty(o.qty - 1)} onPlus={() => void setQty(o.qty + 1)} minusLabel={t.less} plusLabel={t.more} minusOff={o.qty <= 1} plusOff={o.qty >= o.maxQty} /></Row>
        <Line /><KeyVal k={t.foodVat} v={money(o.foodTotal)} /><KeyVal k={t.fee} v={money(o.fee)} /><KeyVal k={t.total} v={money(o.total)} strong />
      </Card>
      <T s={17} w={700} heading>{t.howPay}</T>
      <Col gap={10}>{o.payMethods.map((m) => <Pick key={m} title={t.method[m][0]} sub={t.method[m][1]} on={chosen === m} onPress={() => setMethod(m)} />)}</Col>
      <T s={14}>{t.noShow(o.pickupEndLabel)}</T>
    </Screen>
  );
}
