import type { MyShop } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { useApp } from "../../src/app-state";
import { Badge, Btn, C, Card, Col, Guard, Header, Row, Screen, T, useData } from "../../src/ui";

export default function Pending() {
  const { t, me, loadMe } = useApp();
  const r = useRouter();
  const q = useData<MyShop>("/my-shop", 60);
  const s = q.data;
  useEffect(() => { if (s?.status === "approved") void loadMe().then(() => r.replace("/shop")); }, [s?.status, loadMe, r]);
  const Step = ({ title, sub, done }: { title: string; sub: string; done: boolean }) => <Row gap={14}><Badge size={40} icon={done ? "check" : "clock"} bg={done ? C.yellow : "#FFFFFF"} color={done ? C.ink : C.muted} /><Col flex><T s={16} w={600}>{title}</T><T s={14} c={C.muted}>{sub}</T></Col></Row>;
  return (
    <Screen gap={20} refresh={q.reload} footer={<><Btn kind="outline" label={t.lookAround} onPress={() => { if (r.canDismiss()) r.dismissAll(); r.replace(me?.area ? "/home" : "/location"); }} /></>}>
      <Header /><Badge icon="shop" bg={C.lilac} color={C.plum} alone />
      <Guard q={q}>{(d) => <>
        <Col gap={8}><T s={28} w={800} heading>{{ pending: t.pendTitle, approved: t.pendTitle, needs_info: t.needInfo, rejected: t.rejected, paused: t.shopPaused }[d.status]}</T><T s={16} c={C.muted}>{d.status === "pending" ? t.pendText : (d.reviewNote ?? "")}</T></Col>
        {["needs_info"].includes(d.status) ? <Btn label={t.editDetails} onPress={() => r.push("/shop/register")} /> : null}
        {d.status === "pending" ? <Col gap={18}><Step done title={t.received} sub={d.timeline.receivedLabel} /><Step done={!!d.timeline.licenceLabel} title={d.timeline.licenceLabel ? t.licValid : t.licWait} sub={d.timeline.licenceLabel ?? ""} /><Step done={false} title={t.visit} sub={d.timeline.visitLabel ?? t.visitWait} /></Col> : <Card><T s={14} c={C.muted}>{d.name}</T></Card>}
      </>}</Guard>
    </Screen>
  );
}
