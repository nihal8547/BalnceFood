import type { ShopOrderRow } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useApp } from "../../../src/app-state";
import { Btn, C, Card, Col, Empty, Guard, ltr, Row, Screen, T, useData } from "../../../src/ui";

export default function ShopOrders() {
  const { t, money } = useApp();
  const r = useRouter();
  const q = useData<{ waiting: ShopOrderRow[]; done: ShopOrderRow[] }>("/my-shop/orders", 20);
  const Item = ({ o, done }: { o: ShopOrderRow; done?: boolean }) => <Card><Row gap={14}><T s={23} w={700} c={done ? C.muted : C.ink} style={{ minWidth: 64 }}>{ltr(o.code)}</T><Col flex><T s={16} w={600}>{o.name}</T><T s={14} c={C.muted}>{t.boxes(o.qty)} · {money(o.foodTotal)}</T></Col><T s={14} w={600} c={done ? C.green : C.plum}>{done ? (o.timeLabel ?? t.status[o.status]) : t.paid}</T></Row></Card>;
  return (
    <Screen tabs refresh={q.reload}>
      <T s={21} w={700} heading>{t.orders}</T><Btn kind="yellow" icon="camera" label={t.checkCode} onPress={() => r.push("/shop/check")} />
      <Guard q={q}>{(d) => (d.waiting.length + d.done.length ? <>
        <T s={17} w={700} heading>{t.stillCome(d.waiting.length)}</T><Col gap={10}>{d.waiting.map((o) => <Item key={o.id} o={o} />)}</Col>
        <T s={17} w={700} heading>{t.handed(d.done.length)}</T><Col gap={10}>{d.done.map((o) => <Item key={o.id} o={o} done />)}</Col>
      </> : <Empty title={t.noShopOrders} />)}</Guard>
    </Screen>
  );
}
