import type { OrderView } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { BackHandler, Platform } from "react-native";
import { useApp } from "../../../src/app-state";
import { Badge, Btn, C, Card, Guard, Icon, Row, Screen, T, useData, type IconName } from "../../../src/ui";

export default function Done() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, lang } = useApp();
  const r = useRouter();
  const q = useData<OrderView>(`/orders/${id}`);
  const home = () => { if (r.canDismiss()) r.dismissAll(); r.replace("/home"); };
  useEffect(() => { if (Platform.OS === "web") return; const s = BackHandler.addEventListener("hardwareBackPress", () => { home(); return true; }); return () => s.remove(); });
  const Fact = ({ icon, text }: { icon: IconName; text: string }) => <Row><Icon name={icon} color={C.yellow} /><T s={16} w={600} c="#FFFFFF" flex>{text}</T></Row>;
  return (
    <Screen bg={C.ink} gap={18} footer={<><Btn kind="yellow" label={t.showCode} onPress={() => { if (r.canDismiss()) r.dismissAll(); r.replace("/orders"); r.push(`/order/${id}`); }} /><Btn kind="outlineDark" label={t.home} onPress={home} /></>}>
      <StatusBar style="light" />
      <Guard q={q}>{() => <Badge icon="check" alone />}</Guard>
      {q.data ? <>
        <T s={34} w={800} c="#FFFFFF" heading>{t.confirmed}</T>
        <T s={17} c={C.onDark}>{t.gotFor(money(q.data.usualTotal), money(q.data.foodTotal))}</T>
        <Card tone="plum" gap={14} style={{ padding: 20 }}><Fact icon="shop" text={`${q.data.shop.name}${lang === "ar" ? "، " : ", "}${q.data.shop.area}`} /><Fact icon="clock" text={t.arrive(q.data.pickupEndLabel)} />{q.data.distanceLabel && q.data.walkMinutes ? <Fact icon="send" text={t.walk(q.data.distanceLabel, q.data.walkMinutes)} /> : null}</Card>
      </> : null}
    </Screen>
  );
}
