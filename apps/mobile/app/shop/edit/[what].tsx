import type { MyShop } from "@daraj/shared";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "../../../src/api";
import { PhoneField, phoneReady, type Phone } from "../../../src/PhoneField";
import { useApp } from "../../../src/app-state";
import { TimeField } from "../../../src/TimeField";
import { Btn, C, Card, Col, Field, Guard, Header, IconBtn, ltr, Row, Screen, Sheet, T, useBack, useData } from "../../../src/ui";

function Hours({ s, save }: { s: MyShop; save: (b: object) => Promise<void> }) {
  const { t } = useApp();
  const [a, setA] = useState(s.openTime.slice(0, 5));
  const [b, setB] = useState(s.closeTime.slice(0, 5));
  return <><Row><TimeField label={t.opens} value={a} onChange={setA} /><TimeField label={t.closes} value={b} onChange={setB} /></Row><Btn label={t.save} onPress={() => save({ openTime: a, closeTime: b })} /></>;
}
function OneField({ label, note, start, ltrText, min, k, save }: { label: string; note?: string; start: string; ltrText?: boolean; min: number; k: "address" | "iban"; save: (b: object) => Promise<void> }) {
  const { t } = useApp();
  const [v, setV] = useState(start);
  return <><Field ltrText={ltrText} label={label} value={v} onChangeText={setV} maxLength={k === "iban" ? 42 : 160} autoCapitalize={k === "iban" ? "characters" : "sentences"} />{note ? <T s={14} c={C.muted}>{note}</T> : null}<Btn label={t.save} disabled={v.trim().length < min} onPress={() => save({ [k]: v.trim() })} /></>;
}
function Staff({ s, set }: { s: MyShop; set: (s: MyShop) => void }) {
  const { t, config } = useApp();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState<Phone>({ phone: "", country: "" });
  const [gone, setGone] = useState<MyShop["staff"][number] | null>(null);
  return (
    <>
      <T c={C.muted}>{t.staffText}</T>
      {s.staff.map((p) => <Card key={p.id}><Row><Col flex><T s={16} w={600}>{p.name ?? "—"}</T><T s={14} c={C.muted}>{ltr(p.phone)}</T></Col><IconBtn name="x" bg={C.bg} color={C.red} label={`${t.remove} ${p.name ?? ""}`} onPress={() => setGone(p)} /></Row></Card>)}
      <Card><T s={17} w={700}>{t.addStaff}</T><Field label={t.name} value={name} onChangeText={setName} maxLength={60} />
        <PhoneField label={t.waNumber} value={phone} onChange={setPhone} />
        <Btn label={t.addStaff} disabled={!name.trim() || !phoneReady(phone)} onPress={async () => { set(await api.post<MyShop>("/my-shop/staff", { name: name.trim(), ...phone, country: phone.country || config!.phoneCountries[0]!.code })); setName(""); setPhone({ ...phone, phone: "" }); }} /></Card>
      <Sheet open={!!gone} onClose={() => setGone(null)} title={`${t.remove}: ${gone?.name ?? ""}`}><Btn kind="danger" label={t.remove} onPress={async () => { set(await api.del<MyShop>(`/my-shop/staff/${gone!.id}`)); setGone(null); }} /><Btn kind="outline" label={t.cancel} onPress={() => setGone(null)} /></Sheet>
    </>
  );
}
export default function Edit() {
  const { what } = useLocalSearchParams<{ what: "hours" | "address" | "iban" | "staff" }>();
  const { t } = useApp();
  const back = useBack("/shop/me");
  const q = useData<MyShop>("/my-shop");
  const save = async (b: object) => { q.setData(await api.patch<MyShop>("/my-shop", b)); back(); };
  return (
    <Screen><Header title={{ hours: t.hoursT, address: t.location, iban: t.payout, staff: t.staff }[what]} />
      <Guard q={q}>{(s) => (what === "hours" ? <Hours s={s} save={save} /> : what === "address" ? <OneField label={t.address} start={s.address} min={3} k="address" save={save} /> : what === "iban" ? <OneField label={t.newIban} note={t.ibanText} start="" ltrText min={15} k="iban" save={save} /> : <Staff s={s} set={q.setData} />)}</Guard>
    </Screen>
  );
}
