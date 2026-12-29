import { COMPLAINT_REASONS, type ComplaintReason, type OrderView } from "@daraj/shared";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { PhotoBtn } from "../../../src/PhotoBtn";
import { Btn, C, Card, Col, Field, Guard, Header, Icon, Row, Screen, T, useBack, useData } from "../../../src/ui";

export default function Help() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, toast } = useApp();
  const back = useBack("/orders");
  const q = useData<OrderView>(`/orders/${id}`);
  const [reason, setReason] = useState<ComplaintReason | null>(null);
  const [text, setText] = useState("");
  const [photoId, setPhoto] = useState<string | null>(null);
  return (
    <Screen gap={14} footer={<Btn label={t.sendComplaint} disabled={!reason || !q.data?.canComplain} onPress={async () => { await api.post(`/orders/${id}/complaint`, { reason, text: text.trim(), photoId }); toast(t.complaintSent); back(); }} />}>
      <Header title={t.wrongTitle} />
      <Guard q={q}>{(o) => <>
        <T s={14} c={C.muted}>{[o.offer.title, o.shop.name, money(o.total)].join(" · ")}</T>
        <Col gap={10}>{COMPLAINT_REASONS.map((k) => { const on = k === reason; return <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setReason(k)} style={{ minHeight: 54, borderRadius: 16, paddingHorizontal: 16, justifyContent: "center", backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: on ? C.plum : "transparent" }}><Row><T s={16} w={on ? 600 : 400} flex>{t.reasons[k]}</T>{on ? <Icon name="check" size={20} /> : null}</Row></Pressable>; })}</Col>
        <Field multiline label={t.tellMore} value={text} onChangeText={setText} maxLength={1000} />
        <PhotoBtn kind="complaint" label={t.addPhoto} done={!!photoId} onDone={setPhoto} />
        <Card tone="lilac"><T>{t.refundNote(money(o.total))}</T></Card>
      </>}</Guard>
    </Screen>
  );
}
