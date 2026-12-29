import type { ShopPublic } from "@daraj/shared";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../src/api";
import { useApp } from "../../src/app-state";
import { callPhone, directions } from "../../src/device";
import { Btn, C, Card, Col, Guard, Header, Icon, IconBtn, OfferRow, Row, Screen, T, useBack, useData } from "../../src/ui";

export default function Store() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, appName, fail } = useApp();
  const back = useBack();
  const q = useData<ShopPublic>(`/shops/${id}`, 60);
  const s = q.data;
  if (!s) return <Screen><Header /><Guard q={q}>{() => null}</Guard></Screen>;
  const Fact = ({ a, b }: { a: string; b: string }) => <Col flex><T s={21} w={700} center>{a}</T><T s={13} c={C.muted} center>{b}</T></Col>;
  const kind = t.kind[s.kind];
  return (
    <View style={{ flex: 1, backgroundColor: C.plum }}>
      <Screen refresh={q.reload} top={
        <SafeAreaView edges={[]} style={{ backgroundColor: C.plum }}><Col gap={12} style={{ padding: 20, paddingTop: 12, maxWidth: 560, width: "100%", alignSelf: "center" }}>
          <Row style={{ justifyContent: "space-between" }}><IconBtn name="back" label={t.back} onPress={back} /><IconBtn name="heart" label={s.saved ? t.unsaveShop : t.saveShop} fill={s.saved ? C.yellow : undefined} onPress={async () => { q.setData({ ...s, saved: !s.saved }); await api.put(`/shops/${s.id}/saved`, { on: !s.saved }).catch((e) => { fail(e); void q.reload(); }); }} /></Row>
          <T s={28} w={800} c="#FFFFFF" heading>{s.name}</T><T c={C.onDark}>{s.isOpen ? t.openUntil(kind, s.area, s.closesLabel) : t.closedNow(kind, s.area)}</T>
          <Row gap={10}><Btn flex={1} kind="yellow" icon="send" label={t.directions} onPress={() => directions(s)} /><Btn flex={1} kind="outlineDark" icon="phone" label={t.call} onPress={() => callPhone(s.phone)} /></Row>
        </Col></SafeAreaView>}>
        <Row align="flex-start" style={{ paddingVertical: 6 }}><Fact a={s.rating?.toFixed(1) ?? t.newShop} b={t.ratings(s.ratingCount)} /><Fact a={s.usualOfferTime ?? "–"} b={t.usualTime} /><Fact a={s.distanceLabel ?? "–"} b={t.away} /></Row>
        <T s={19} w={700} heading>{t.todaysOffer}</T>
        {s.offers.length ? <Col gap={12}>{s.offers.map((o) => <OfferRow key={o.id} o={o} />)}</Col> : <T c={C.muted}>{t.noOfferNow}</T>}
        {s.reviews.length ? <T s={19} w={700} heading>{t.buyersSaid}</T> : null}
        {s.reviews.map((v) => <Card key={v.id} gap={8}><Row><T w={600} flex>{v.name}</T><Icon name="star" size={18} color={C.ink} fill={C.yellow} /><T w={700}>{String(v.stars)}</T></Row><T>{v.text}</T></Card>)}
        <Row gap={10}><Icon name="doc" color={C.green} /><T s={14} w={600} c={C.green} flex>{t.checked(appName)}</T></Row>
      </Screen>
    </View>
  );
}
