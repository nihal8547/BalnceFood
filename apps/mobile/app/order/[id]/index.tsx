import type { OrderView } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { callPhone, directions } from "../../../src/device";
import { Btn, C, Card, Col, FoodTile, Guard, Header, Icon, IconBtn, Line, ltr, Row, Screen, Sheet, T, useCountdown, useData } from "../../../src/ui";

export default function Pickup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, duration } = useApp();
  const r = useRouter();
  // The shop may confirm the pickup while this page is open.
  const q = useData<OrderView>(`/orders/${id}`, 10);
  const left = useCountdown(q.data?.pickupSecondsLeft, q.at) ?? 0;
  const [ask, setAsk] = useState(false);
  const o = q.data;
  if (!o) return <Screen><Header title={t.pickup} /><Guard q={q}>{() => null}</Guard></Screen>;
  const paid = o.status === "paid";
  return (
    <Screen refresh={q.reload} footer={paid ? <Btn label={t.haveFood} onPress={() => setAsk(true)} /> : o.canRate ? <Btn label={t.sendRating} onPress={() => r.push(`/order/${o.id}/rate`)} /> : null}>
      <Header title={paid ? t.pickup : t.status[o.status]} right={o.canComplain ? <IconBtn name="help" label={t.help} onPress={() => r.push(`/order/${o.id}/help`)} /> : null} />
      <Card gap={14} style={{ padding: 20 }}>
        {paid && o.qr && o.code ? <>
          <T s={16} w={600} center>{t.showThis}</T>
          <View style={{ alignItems: "center" }} accessible accessibilityLabel={o.code}><QRCode value={o.qr} size={190} color={C.ink} backgroundColor="#FFFFFF" /></View>
          <T s={42} w={800} center style={{ letterSpacing: 10, writingDirection: "ltr" }}>{ltr(o.code)}</T><Line dash />
        </> : null}
        <Row><FoodTile icon={o.offer.icon} size={54} /><Col flex><T s={16} w={600}>{t.itemsN(o.offer.title, o.qty)}</T><T s={14} c={C.muted}>{t.paidN(money(o.total))} · {o.dateLabel}</T></Col></Row>
      </Card>
      {paid ? <Card tone="yellow"><Row><Icon name="clock" color={C.ink} /><Col flex><T s={18} w={700}>{left ? t.timeLeft(duration(left)) : t.pickupOver}</T><T s={14}>{t.pickBefore(o.pickupEndLabel)}</T></Col></Row></Card> : null}
      <Card><T s={17} w={700}>{o.shop.name}</T><T c={C.muted}>{o.shop.address}</T><Row gap={10}><Btn flex={1} kind="outline" icon="send" label={t.directions} onPress={() => directions(o.shop)} /><Btn flex={1} kind="outline" icon="phone" label={t.call} onPress={() => callPhone(o.shop.phone)} /></Row></Card>
      <Sheet open={ask} onClose={() => setAsk(false)} title={t.haveFoodAsk} text={t.haveFoodText}><Btn label={t.haveFood} onPress={async () => { await api.post(`/orders/${o.id}/collected`); setAsk(false); r.replace(`/order/${o.id}/rate`); }} /><Btn kind="outline" label={t.cancel} onPress={() => setAsk(false)} /></Sheet>
    </Screen>
  );
}
