import type { ShopOrderRow } from "@daraj/shared";
import { useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Badge, Btn, C, Card, Col, FoodTile, KeyVal, Line, Row, Screen, T, useBack } from "../../../src/ui";

export default function Handover() {
  const p = useLocalSearchParams<{ id: string; o: string }>();
  const { t, toast } = useApp();
  const back = useBack("/shop/orders");
  const [problem, setProblem] = useState(false);
  const o = JSON.parse(p.o) as ShopOrderRow;
  return (
    <Screen bg={C.ink} gap={18} footer={<><Btn kind="yellow" label={t.handedOver} onPress={async () => { await api.post(`/my-shop/orders/${p.id}/hand-over`); toast(t.handedOver); back(); }} /><Btn kind="outlineDark" label={problem ? t.back : t.problem} onPress={() => (problem ? back() : setProblem(true))} /></>}>
      <StatusBar style="light" />
      <Badge icon="check" alone /><T s={32} w={800} c="#FFFFFF" heading>{t.codeRight}</T>
      <Card gap={14} style={{ padding: 18 }}><Row gap={14}><FoodTile icon={o.icon} size={72} /><Col flex><T s={19} w={700}>{o.title}</T><T s={18} w={700} c={C.plum}>{t.handOver(o.qty)}</T></Col></Row><Line /><KeyVal k={t.name} v={o.name} /><KeyVal k={t.payment} v={t.paidInApp} /></Card>
      <T s={17} w={600} c={C.yellow}>{problem ? t.problemText : t.noMoney}</T>
    </Screen>
  );
}
