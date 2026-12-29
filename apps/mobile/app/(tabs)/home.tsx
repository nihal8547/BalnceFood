import { CATEGORIES, type Category, type HomeView, type Me, type OfferCard } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "../../src/api";
import { useApp } from "../../src/app-state";
import { Btn, C, Chip, Col, Food, Guard, Icon, IconBtn, OfferRow, Row, Screen, SideScroll, Steps, T, useCountdown, useData } from "../../src/ui";

function Featured({ o, at, reload }: { o: OfferCard; at: number; reload: () => void }) {
  const { t, duration } = useApp();
  const left = useCountdown(o.next?.inSec, at, () => setTimeout(reload, 1500));
  const r = useRouter();
  return (
    <Pressable accessibilityRole="button" onPress={() => r.push({ pathname: "/offer/[id]", params: { id: o.id } })} style={{ backgroundColor: C.ink, borderRadius: 22, padding: 18, gap: 14 }}>
      <Row><Col flex gap={1}><T s={14} c={C.onDark}>{o.next ? t.nextDrop : t.near}</T><T s={27} w={800} c={C.yellow}>{o.next && left !== null ? t.inTime(duration(left)) : t.lowest}</T><T w={600} c="#FFFFFF" lines={1}>{o.shop.name}{t.listJoin}{o.title}</T></Col><Food icon={o.icon} size={78} /></Row>
      <Steps steps={o.steps} h={[104, 44]} dark />
    </Pressable>
  );
}
type Filter = "all" | "veg" | "meat" | Category;
export default function Home() {
  const { t, lang, setMe, toast } = useApp();
  const r = useRouter();
  const [f, setF] = useState<Filter>("all");
  const home = useData<HomeView>("/home", 60);
  const list = useData<OfferCard[]>(f === "all" ? null : f === "veg" || f === "meat" ? `/offers?veg=${f === "veg"}` : `/offers?categories=${f}`);
  const filters: [Filter, string][] = [["all", t.all], ["veg", t.veg], ["meat", t.meat], ...CATEGORIES.map((c) => [c, t.category[c]] as [Filter, string])];
  const refresh = () => Promise.all([home.reload(), list.reload()]);
  return (
    <Screen tabs refresh={refresh}>
      <Guard q={home}>{(d) => {
        const offers = f === "all" ? d.offers.filter((o) => o.id !== d.featured?.id) : (list.data ?? []);
        return (
          <>
            <Row>
              <Pressable accessibilityRole="button" accessibilityLabel={t.changeLocation} onPress={() => r.push("/location")} style={{ flex: 1 }}><Row gap={8}><Icon name="pin" /><Col flex><T s={16} w={700} lines={1}>{[d.area.name, d.area.city].filter(Boolean).join(lang === "ar" ? "، " : ", ")}</T><T s={13} c={C.muted}>{t.within(lang === "ar" ? `${d.radiusM / 1000} كم` : `${d.radiusM / 1000} km`)}</T></Col></Row></Pressable>
              <View><IconBtn name="bell" label={t.notifications} onPress={() => r.push("/notifications")} />{d.unread ? <View pointerEvents="none" style={{ position: "absolute", top: 9, right: 9, width: 11, height: 11, borderRadius: 6, backgroundColor: C.red, borderWidth: 2, borderColor: "#FFFFFF" }} /> : null}</View>
            </Row>
            <Row gap={10}><Pressable accessibilityRole="search" onPress={() => r.push("/search")} style={{ flex: 1, height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#FFFFFF", justifyContent: "center" }}><Row gap={10}><Icon name="search" size={20} color={C.muted} /><T c={C.muted} flex lines={1}>{t.searchHint}</T></Row></Pressable><IconBtn name="filter" label={t.filter} onPress={() => r.push("/search")} size={48} /></Row>
            {d.offers.length ? (
              <>
                {d.featured ? <Featured o={d.featured} at={home.at} reload={home.reload} /> : null}
                <SideScroll bleed>{filters.map(([k, l]) => <Chip key={k} label={l} on={f === k} onPress={() => setF(k)} />)}</SideScroll>
                <Row><T s={19} w={700} flex heading>{t.near}</T><T s={14} c={C.muted}>{t.nearest}</T></Row>
                <Col gap={12}>{offers.map((o) => <OfferRow key={o.id} o={o} />)}{f !== "all" && list.data && !offers.length ? <T c={C.muted}>{t.noMatch}</T> : null}</Col>
              </>
            ) : (
              <Col gap={14} style={{ paddingTop: 40 }}>
                <Row gap={5} align="flex-end" style={{ justifyContent: "center", paddingBottom: 12 }}>{[120, 92, 64, 36].map((h) => <View key={h} style={{ width: 46, height: h, borderRadius: 8, borderWidth: 2, borderColor: C.lilacBar }} />)}</Row>
                <T s={24} w={700} center heading>{t.noOffers}</T><T s={16} c={C.muted} center>{t.noOffersText}</T>
                <Btn label={d.startAlertOn ? t.tellMeOn : t.tellMe} icon={d.startAlertOn ? "check" : undefined} disabled={d.startAlertOn} onPress={async () => { await api.put("/start-alert", { on: true }); toast(t.tellMeOn); await home.reload(); }} style={{ marginTop: 12 }} />
                {d.radiusM < 5000 ? <Btn kind="outline" label={t.within5} onPress={async () => { setMe(await api.patch<Me>("/me", { radiusM: 5000 })); await home.reload(); }} /> : null}
              </Col>
            )}
          </>
        );
      }}</Guard>
    </Screen>
  );
}
