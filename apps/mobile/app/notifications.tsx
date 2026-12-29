import type { NotificationView } from "@daraj/shared";
import { useRouter, type Href } from "expo-router";
import { Pressable } from "react-native";
import { useApp } from "../src/app-state";
import { Badge, C, Col, Empty, Guard, Header, IconBtn, Row, Screen, T, useData, type IconName } from "../src/ui";

const ICON: Record<string, IconName> = { price: "wallet", last_one: "wallet", saved_offer: "shop", nearby_offer: "shop", offers_started: "shop", pickup_ending: "clock", rate: "star", refunded: "refresh", complaint_rejected: "help", shop_status: "shop", shop_order: "bag" };
export default function Notifications() {
  const { t } = useApp();
  const r = useRouter();
  const q = useData<NotificationView[]>("/notifications");
  const Item = ({ n }: { n: NotificationView }) => (
    <Pressable disabled={!n.link} onPress={() => r.push(n.link as Href)} style={{ backgroundColor: "#FFFFFF", borderRadius: 18, padding: 14 }}>
      <Row align="flex-start"><Badge size={46} icon={ICON[n.kind] ?? "bell"} bg={n.read ? C.lilac : C.yellow} /><Col flex gap={2}><T s={16} w={600}>{n.title}</T><T s={14} c={C.muted}>{n.body}</T></Col><T s={13} c={C.muted}>{n.timeLabel}</T></Row>
    </Pressable>
  );
  return (
    <Screen gap={12} refresh={q.reload}>
      <Header title={t.notifications} right={<IconBtn name="filter" label={t.alertSettings} onPress={() => r.push("/alerts")} />} />
      <Guard q={q}>{(l) => (l.length ? <>{[true, false].map((d) => { const part = l.filter((n) => n.today === d); return part.length ? <Col key={String(d)} gap={10}><T s={14} w={600} c={C.muted}>{d ? t.today : t.earlier}</T>{part.map((n) => <Item key={n.id} n={n} />)}</Col> : null; })}</> : <Empty icon="bell" title={t.noNotifications} />)}</Guard>
    </Screen>
  );
}
