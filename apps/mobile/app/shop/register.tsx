import { SHOP_KINDS, type AreaView, type MyShop, type ShopKind } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "../../src/api";
import { useApp } from "../../src/app-state";
import { whereAmI } from "../../src/device";
import { PhotoBtn } from "../../src/PhotoBtn";
import { Btn, C, Chip, Chips, Col, Field, Header, Row, Screen, T, useBack, useData } from "../../src/ui";

export default function Register() {
  const { t, loadMe, toast } = useApp();
  const r = useRouter();
  const back = useBack("/");
  const areas = useData<AreaView[]>("/areas?q=");
  const [f, setF] = useState({ name: "", crNumber: "", licenceNumber: "", iban: "", address: "" });
  const [kind, setKind] = useState<ShopKind>("bakery");
  const [areaId, setArea] = useState<string | null>(null);
  const [photoId, setPhoto] = useState<string | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const ok = areaId && Object.values(f).every((v) => v.trim().length >= 2);
  const parts = [!!f.name.trim(), !!f.crNumber.trim() && !!f.licenceNumber.trim() && !!f.iban.trim(), !!ok];
  const send = async () => { await api.post<MyShop>("/my-shop", { ...f, kind, areaId, photoId, ...(pin ?? {}) }); await loadMe(); r.replace("/shop/pending"); };
  return (
    <Screen footer={<Btn label={t.sendReview} disabled={!ok} onPress={send} />}>
      <Header title={t.regTitle} onBack={back} />
      <Row gap={8}>{parts.map((on, i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: on ? C.plum : C.line }} />)}</Row>
      <Field label={t.shopName} value={f.name} onChangeText={set("name")} maxLength={60} />
      <Col gap={8}><T s={14} w={600}>{t.shopKind}</T><Chips>{SHOP_KINDS.map((k) => <Chip key={k} label={t.kind[k]} on={kind === k} onPress={() => setKind(k)} />)}</Chips></Col>
      <Field ltrText label={t.cr} value={f.crNumber} onChangeText={set("crNumber")} keyboardType="number-pad" maxLength={30} />
      <Field ltrText label={t.licence} value={f.licenceNumber} onChangeText={set("licenceNumber")} maxLength={30} />
      <Field ltrText label={t.iban} value={f.iban} onChangeText={set("iban")} autoCapitalize="characters" autoCorrect={false} maxLength={42} />
      <Col gap={8}><T s={14} w={600}>{t.area}</T><Chips>{(areas.data ?? []).map((a) => <Chip key={a.id} label={a.name} on={areaId === a.id} onPress={() => setArea(a.id)} />)}</Chips></Col>
      <Field label={t.address} placeholder={t.addressHint} value={f.address} onChangeText={set("address")} maxLength={160} />
      <Btn kind="outline" icon={pin ? "check" : "pin"} label={pin ? t.pinSet : t.pinHere} onPress={async () => { const p = await whereAmI(); if (p) setPin(p); else toast(t.locationDenied); }} />
      <PhotoBtn kind="shop" label={t.photo} done={!!photoId} onDone={setPhoto} />
    </Screen>
  );
}
