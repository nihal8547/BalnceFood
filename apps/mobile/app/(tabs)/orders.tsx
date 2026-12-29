import type { OrderView } from "@daraj/shared";
import { useRouter } from "expo-router";
import { Pressable } from "react-native";
import { useApp } from "../../src/app-state";
import { Btn, C, Card, Col, Empty, FoodTile, Guard, ltr, Row, Screen, T, useData } from "../../src/ui";

export default function Orders() {
  const { t, money } = useApp();
  const r = useRouter();
  const q = useData<{ active: OrderView[]; past: OrderView[] }>("/orders", 60);
  const open = (o: OrderView, page: "" | "/rate" | "/pay" = "") => r.push(`/order/${o.id}${page}` as "/order/[id]");
  return (
    <Screen tabs refresh={q.reload}>
      <T s={21} w={700} heading>{t.myOrders}</T>
      <Guard q={q}>{(d) => (d.active.length + d.past.length === 0 ? <Empty title={t.noOrders} text={t.noOrdersText}><Btn label={t.seeOffers} onPress={() => r.navigate("/home")} style={{ minWidth: 200 }} /></Empty> : (
        <>
          {d.active.map((o) => (
            <Card key={o.id} tone="ink" gap={14}>
              <Row gap={14}><FoodTile icon={o.offer.icon} tone={C.plum} /><Col flex gap={1}><T s={14} w={600} c={C.yellow}>{o.status === "held" ? t.status.held : t.ready}</T><T s={19} w={700} c="#FFFFFF" lines={2}>{o.offer.title}</T><T s={14} c={C.onDark}>{t.until(o.shop.name, o.pickupEndLabel)}</T></Col></Row>
              <Btn kind="yellow" label={o.status === "held" ? t.pay(money(o.total)) : t.showCodeN(ltr(o.code ?? ""))} onPress={() => open(o, o.status === "held" ? "/pay" : "")} />
            </Card>
          ))}
          {d.past.length ? <T s={18} w={700} heading style={{ paddingTop: 4 }}>{t.past}</T> : null}
          {d.past.map((o) => (
            <Card key={o.id}>
              <Pressable accessibilityRole="button" onPress={() => open(o)}><Row><FoodTile icon={o.offer.icon} size={60} /><Col flex gap={1}><T s={16} w={600}>{o.offer.title}</T><T s={13} c={C.muted}>{o.shop.name} · {o.dateLabel}</T><T s={13} w={600} c={o.status === "picked_up" ? C.green : C.red}>{t.status[o.status]}</T></Col><T s={16} w={700}>{money(o.total)}</T></Row></Pressable>
              {o.canRate ? <Btn kind="outline" label={t.sendRating} onPress={() => open(o, "/rate")} /> : null}
            </Card>
          ))}
        </>
      ))}</Guard>
    </Screen>
  );
}
