import type { OfferCard, OfferDetail, OrderView } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { api, ApiFail } from "../../src/api";
import { useApp } from "../../src/app-state";
import { Btn, C, Card, Col, Food, FoodTile, Guard, Header, Icon, IconBtn, Info, Line, OfferRow, Row, Screen, Steps, T, useBack, useCountdown, useData } from "../../src/ui";

function SoldOut({ o, reload }: { o: OfferDetail; reload: () => void }) {
  const { t, money, toast } = useApp();
  const like = useData<OfferCard[]>(`/offers/${o.id}/similar`);
  return (
    <Screen gap={18}>
      <Header />
      <FoodTile icon={o.icon} size={88} alone />
      <T s={28} w={800} heading>{t.soldOutTitle(o.title)}</T>
      <T s={16} c={C.muted}>{t.soldOutText(o.soldOutLabel, o.lastSoldPrice === null ? null : money(o.lastSoldPrice))}</T>
      <Btn label={o.saved ? t.savedTomorrow : t.saveTomorrow} icon={o.saved ? "check" : undefined} disabled={o.saved} onPress={async () => { await api.put(`/shops/${o.shop.id}/saved`, { on: true }); toast(t.savedTomorrow); reload(); }} />
      {like.data?.length ? <><T s={18} w={700} heading>{t.similar}</T><Col gap={12}>{like.data.map((x) => <OfferRow key={x.id} o={x} />)}</Col></> : null}
    </Screen>
  );
}
export default function Offer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, money, market, lang, fail } = useApp();
  const r = useRouter();
  const back = useBack();
  const q = useData<OfferDetail>(`/offers/${id}`, 30);
  useCountdown(q.data?.next?.inSec, q.at, () => setTimeout(() => void q.reload(), 1500));
  const o = q.data;
  if (!o) return <Screen><Header /><Guard q={q}>{() => null}</Guard></Screen>;
  if (o.state === "sold_out") return <SoldOut o={o} reload={q.reload} />;
  const live = o.state === "live";
  const names = (l: OfferDetail["allergens"]) => l.map((a) => t.allergen[a]).join(t.listJoin);
  const buy = async () => {
    try {
      const order = await api.post<OrderView>("/orders", { offerId: o.id, qty: 1 });
      r.push(`/order/${order.id}/pay`);
    } catch (e) {
      if (e instanceof ApiFail && e.code === "sold_out") await q.reload();
      else fail(e);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      <Screen pad={0} gap={18} refresh={q.reload} footer={undefined}>
        <View style={{ marginTop: -12, backgroundColor: C.lilac, padding: 20, paddingTop: 16 }}>
          <Row align="flex-start" style={{ justifyContent: "space-between" }}>
            <IconBtn name="back" label={t.back} onPress={back} /><Food icon={o.icon} size={170} />
            <IconBtn name="heart" label={o.saved ? t.unsaveShop : t.saveShop} fill={o.saved ? C.yellow : undefined} onPress={async () => { q.setData({ ...o, saved: !o.saved }); await api.put(`/shops/${o.shop.id}/saved`, { on: !o.saved }).catch((e) => { fail(e); void q.reload(); }); }} />
          </Row>
        </View>
        <Col gap={18} style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
          <Col gap={4}><T s={14} w={600} c={o.veg ? C.green : C.muted}>{o.veg ? t.veg : t.meat}</T><T s={28} w={800} heading>{o.title}</T>
            <Pressable accessibilityRole="link" onPress={() => r.push(`/store/${o.shop.id}`)} style={{ minHeight: 44, justifyContent: "center" }}><Row gap={2}><T w={600} c={C.plum}>{[o.shop.name, o.distanceLabel].filter(Boolean).join(" · ")}</T><Icon name="chevron" size={18} /></Row></Pressable></Col>
          <Card>
            <Row><T s={17} w={700} flex heading>{t.steps(lang === "ar" ? market.symbolAr : market.symbolEn)}</T><T s={14} w={700} c={o.left <= 5 ? C.red : C.muted}>{live ? t.left(o.left) : { scheduled: t.soonTag, paused: t.pausedTag, ended: t.endedTag, live: "", sold_out: "" }[o.state]}</T></Row>
            <Steps steps={o.steps} nowLabel={t.now} />
            <T s={14} c={C.muted}>{!live ? t.notOnSale : o.next ? t.dropsTo(money(o.next.price), o.next.label, o.next.last) : o.steps[o.steps.length - 1]?.state === "now" ? t.atLowest : t.priceHeld}</T>
          </Card>
          <Card>
            <T s={17} w={700} heading>{t.inBox}</T><T>{o.contents}{/[.!؟]$/.test(o.contents) ? " " : ". "}{t.usual(money(o.usualPrice))}</T><Line />
            <Info icon="clock" title={t.made(o.madeLabel)} sub={t.eatBefore(o.eatBeforeLabel)} />
            <Info icon="bag" title={t.pickBefore(o.pickupEndLabel)} sub={t.ownBag} />
            <Info icon="help" title={o.allergens.length ? t.allergens(names(o.allergens)) : t.noAllergens} sub={o.kitchenAllergens.length ? t.kitchen(names(o.kitchenAllergens)) : t.kitchenAsk} />
          </Card>
        </Col>
      </Screen>
      <View style={{ borderTopWidth: 1, borderColor: C.line, backgroundColor: "#FFFFFF", padding: 14, paddingHorizontal: 20, paddingBottom: 22 }}>
        <Row gap={10} style={{ maxWidth: 520, width: "100%", alignSelf: "center" }}>
          <Btn small flex={1} kind="outline" icon={o.alert ? "check" : undefined} label={o.alert ? t.alertSet : o.next ? t.alertAt(money(o.next.price)) : t.alertOnlyOne} disabled={!live} onPress={() => r.push(`/alert/${o.id}`)} />
          <Btn small flex={1} kind="yellow" label={t.buyAt(money(o.price))} disabled={!live} onPress={buy} />
        </Row>
      </View>
    </View>
  );
}
