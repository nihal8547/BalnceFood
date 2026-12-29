import type { ShopEarnings } from "@daraj/shared";
import { Share, View } from "react-native";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Btn, C, Card, Col, Guard, Icon, KeyVal, Line, Row, Screen, T, useData } from "../../../src/ui";

export default function Earnings() {
  const { t, money, plainMoney } = useApp();
  const q = useData<ShopEarnings>("/my-shop/earnings");
  return (
    <Screen tabs refresh={q.reload}>
      <T s={21} w={700} heading>{t.earnings}</T>
      <Guard q={q}>{(d) => { const top = Math.max(1, ...d.days.map((x) => x.net)); return <>
        <Col><T c={C.muted}>{t.last7}</T><T s={38} w={800}>{money(d.total7)}</T></Col>
        <Card><Row gap={6} align="flex-end">{d.days.map((x, i) => <View key={i} accessible accessibilityLabel={`${x.label}, ${money(x.net)}`} style={{ flex: 1, gap: 6 }}><T s={11} w={x.today ? 700 : 400} center lines={1}>{plainMoney(Math.round(x.net / 100) * 100)}</T><View style={{ height: 4 + 126 * (x.net / top), borderRadius: 8, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, backgroundColor: x.today ? C.yellow : C.plum }} /><T s={12} w={x.today ? 700 : 500} c={x.today ? C.ink : C.muted} center lines={1}>{x.label}</T></View>)}</Row></Card>
        <Card tone="lilac"><Row><Icon name="wallet" /><Col flex><T s={16} w={600}>{t.arrives(money(d.arrivesTomorrow))}</T><T s={14} c={C.muted}>{t.eachDay}</T></Col></Row></Card>
        <Card><T s={17} w={700}>{t.todayDetail}</T><KeyVal k={t.boxesSold(d.today.boxes)} v={money(d.today.food)} /><KeyVal k={t.commission(d.today.commissionPct)} v={money(-d.today.commission)} /><Line /><KeyVal strong k={t.youGet} v={money(d.today.net)} /></Card>
        <Btn kind="outline" label={t.statement} onPress={async () => { const { csv } = await api.get<{ csv: string }>("/my-shop/statement"); await Share.share({ message: csv }).catch(() => null); }} />
      </>; }}</Guard>
    </Screen>
  );
}
