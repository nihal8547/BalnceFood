import { ALLERGENS, CATEGORIES, FOOD_ICONS, type Allergen, type Category, type FoodIcon, type OfferTimes, type PricePreview, type ShopItem } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { api, ApiFail } from "../../src/api";
import { useApp } from "../../src/app-state";
import { TimeField } from "../../src/TimeField";
import { Btn, C, Card, Chip, Chips, Col, Field, Food, Header, Row, Screen, SideScroll, Stepper, Steps, T, useBack, useData } from "../../src/ui";

const STEP = 100;
export default function NewOffer() {
  const { t, money, market, lang, plainMoney } = useApp();
  const r = useRouter();
  const back = useBack("/shop");
  const items = useData<ShopItem[]>("/my-shop/items");
  const [page, setPage] = useState<1 | 2>(1);
  const [itemId, setItem] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [f, setF] = useState({ title: "", contents: "", icon: "fatayer" as FoodIcon, category: "bakery" as Category, veg: true, allergens: [] as Allergen[], qty: 10, usual: "", madeAt: "14:00", eatBefore: "23:00", start: "19:00", pickupEnd: "21:30", first: 0, last: 0 });
  const set = (x: Partial<typeof f>) => { setTouched(true); setF((o) => ({ ...o, ...x })); };
  const fill = (i: ShopItem) => { setItem(i.id); setF((o) => ({ ...o, title: i.title, contents: i.contents, icon: i.icon, category: i.category, veg: i.veg, allergens: i.allergens, usual: String(i.usualPrice / 100), first: 0, last: 0 })); };
  // The server suggests times that fit the hour it is now. The shop can change them.
  const times = useData<OfferTimes>("/my-shop/times").data;
  const ownTimes = useRef(false);
  useEffect(() => { if (times && !ownTimes.current) setF((o) => ({ ...o, ...times })); }, [times]);
  const setTime = (x: Partial<OfferTimes>) => { ownTimes.current = true; set(x); };
  const list = items.data;
  useEffect(() => { if (list?.[0] && !itemId && !touched) fill(list[0]); }, [list, itemId, touched]);
  const usual = Math.round(Number(f.usual) * 100) || 0;

  const [prev, setPrev] = useState<{ d?: PricePreview; err?: string }>({});
  const ask = useRef(0);
  useEffect(() => {
    if (page !== 2 || !f.first) return;
    const n = ++ask.current;
    const i = setTimeout(async () => {
      try { const d = await api.post<PricePreview>("/my-shop/preview", { firstPrice: f.first, lastPrice: f.last, start: f.start }); if (n === ask.current) setPrev({ d }); } catch (e) { if (n === ask.current) setPrev((p) => ({ ...p, err: e instanceof ApiFail ? e.message : t.noServer })); }
    }, 250);
    return () => clearTimeout(i);
  }, [page, f.first, f.last, f.start, t]);

  const unit = lang === "ar" ? market.symbolAr : market.symbolEn;
  if (page === 1) {
    const next = () => {
      // A first suggestion only. The shop changes it, and the server checks it.
      if (!f.first) setF((o) => ({ ...o, first: Math.max(STEP, Math.round((usual * 0.66) / STEP) * STEP), last: Math.max(STEP, Math.round((usual * 0.42) / STEP) * STEP) }));
      setPage(2);
    };
    const ok = f.title.trim().length >= 2 && f.contents.trim().length >= 3 && usual >= 100;
    return (
      <Screen footer={<>{!ok && touched ? <T s={14} c={C.muted} center>{t.fillAll}</T> : null}<Btn label={t.nextPrice} disabled={!ok} onPress={next} /></>}>
        <Header title={t.newOffer} right={<T s={14} w={600} c={C.muted}>{t.of2(1)}</T>} />
        <T s={14} w={600} style={{ marginBottom: -6 }}>{t.regular}</T>
        <SideScroll gap={10}>
          {[...(list ?? []), null].map((i) => { const on = i ? itemId === i.id : !itemId && touched; return <Pressable key={i?.id ?? "new"} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { if (i) fill(i); else { setItem(null); set({ title: "", contents: "", usual: "", allergens: [], first: 0, last: 0 }); } }} style={{ width: 112, minHeight: 104, borderRadius: 16, padding: 10, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: on ? C.plum : "transparent", alignItems: "center", justifyContent: "center", gap: 6 }}>{i ? <Food icon={i.icon} size={50} /> : <T s={28} c={C.plum}>+</T>}<T s={13} w={600} center lines={2}>{i?.title ?? t.newItem}</T></Pressable>; })}
        </SideScroll>
        {!itemId ? <>
          <Field label={t.itemName} value={f.title} onChangeText={(title) => set({ title })} maxLength={60} />
          <Col gap={8}><T s={14} w={600}>{t.picture}</T><Row gap={8} wrap>{FOOD_ICONS.map((k) => <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: f.icon === k }} accessibilityLabel={k} onPress={() => set({ icon: k })} style={{ width: 58, height: 58, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: f.icon === k ? C.plum : "transparent", alignItems: "center", justifyContent: "center" }}><Food icon={k} size={40} /></Pressable>)}</Row></Col>
          <Col gap={8}><T s={14} w={600}>{t.cat}</T><Chips>{CATEGORIES.map((c) => <Chip key={c} label={t.category[c]} on={f.category === c} onPress={() => set({ category: c })} />)}</Chips></Col>
        </> : null}
        <Field label={t.whatIn} placeholder={t.whatInHint} value={f.contents} onChangeText={(contents) => set({ contents })} maxLength={300} />
        <Row align="flex-end"><Col flex gap={6}><T s={14} w={600}>{t.howMany}</T><View style={{ minHeight: 52, justifyContent: "center" }}><Stepper bg="#FFFFFF" value={String(f.qty)} onMinus={() => set({ qty: Math.max(1, f.qty - 1) })} onPlus={() => set({ qty: Math.min(200, f.qty + 1) })} minusLabel={t.less} plusLabel={t.more} /></View></Col>
          <Field ltrText style={{ flex: 1 }} label={`${t.usualPrice} (${unit})`} value={f.usual} onChangeText={(v) => set({ usual: v.replace(/[^\d.]/g, ""), first: 0, last: 0 })} keyboardType="decimal-pad" maxLength={8} /></Row>
        <Col gap={8}><T s={14} w={600}>{t.type}</T><Chips><Chip label={t.veg} on={f.veg} onPress={() => set({ veg: true })} /><Chip label={t.meat} on={!f.veg} onPress={() => set({ veg: false })} /></Chips></Col>
        <Row><TimeField label={t.madeAt} value={f.madeAt} onChange={(madeAt) => setTime({ madeAt })} /><TimeField label={t.eatBy} value={f.eatBefore} onChange={(eatBefore) => setTime({ eatBefore })} /></Row>
        <Col gap={8}><T s={14} w={600}>{t.allergensT}</T><Chips>{ALLERGENS.map((a) => <Chip key={a} label={t.allergen[a]} on={f.allergens.includes(a)} onPress={() => set({ allergens: f.allergens.includes(a) ? f.allergens.filter((x) => x !== a) : [...f.allergens, a] })} />)}</Chips></Col>
      </Screen>
    );
  }
  const live = async () => {
    const { usual: _u, first, last, ...rest } = f;
    const { id } = await api.post<{ id: string }>("/my-shop/offers", { ...rest, title: f.title.trim(), contents: f.contents.trim(), itemId, usualPrice: usual, firstPrice: first, lastPrice: last });
    back();
    r.push(`/shop/offer/${id}`);
  };
  const d = prev.d;
  return (
    <Screen footer={<Btn kind="yellow" label={t.goLive} disabled={!d || !!prev.err} onPress={live} />}>
      <Header title={t.steps(unit)} onBack={() => setPage(1)} right={<T s={14} w={600} c={C.muted}>{t.of2(2)}</T>} />
      <T c={C.muted}>{t.stepsText}</T>
      <Card><Row><T w={600} s={16} flex>{t.firstPrice}</T><Stepper big value={plainMoney(f.first)} onMinus={() => set({ first: Math.max(STEP, f.first - STEP) })} onPlus={() => set({ first: f.first + STEP })} minusLabel={t.lowerFirst} plusLabel={t.raiseFirst} /></Row></Card>
      <Card><Row><T w={600} s={16} flex>{t.minPrice}</T><Stepper big value={plainMoney(f.last)} onMinus={() => set({ last: Math.max(STEP, f.last - STEP) })} onPlus={() => set({ last: f.last + STEP })} minusLabel={t.lowerMin} plusLabel={t.raiseMin} /></Row></Card>
      {prev.err ? <T w={600} c={C.red}>{prev.err}</T> : null}
      <Card><T s={14} w={600} c={C.muted}>{t.steps(unit)}</T>{d ? <Steps steps={d.steps.map((s, i) => ({ ...s, state: i ? "next" : "now" }))} /> : <View style={{ height: 150 }} />}</Card>
      <Row><TimeField label={t.starts} value={f.start} onChange={(start) => setTime({ start })} /><TimeField label={t.pickEnds} value={f.pickupEnd} onChange={(pickupEnd) => setTime({ pickupEnd })} /></Row>
      {d ? <Card tone="lilac" gap={2}><T s={14}>{t.perBox}</T><T s={22} w={700}>{t.range(money(d.netMin), money(d.netMax))}</T><T s={14} c={C.muted}>{t.afterCom(d.commissionPct)}</T></Card> : null}
    </Screen>
  );
}
