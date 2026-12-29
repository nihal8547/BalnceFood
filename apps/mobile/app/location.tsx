import type { AreaView, Me } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { whereAmI } from "../src/device";
import { Btn, C, Chip, Chips, Col, Field, forgetAll, Guard, Header, Icon, Row, Screen, T, useData } from "../src/ui";

const FAR = [1000, 2000, 3000, 5000, 10000];
export default function Location() {
  const { t, me, setMe, lang, toast } = useApp();
  const r = useRouter();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [area, setArea] = useState(me?.area?.id ?? null);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [far, setFar] = useState(me?.radiusM ?? 2000);
  const areas = useData<AreaView[]>(`/areas?q=${encodeURIComponent(q)}`);
  useEffect(() => { const i = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(i); }, [text]);
  const km = (m: number) => (lang === "ar" ? `${m / 1000} كم` : `${m / 1000} km`);
  const save = async () => { setMe(await api.patch<Me>("/me", { ...(here ?? { areaId: area }), radiusM: far })); forgetAll(); if (r.canDismiss()) r.dismissAll(); r.replace("/home"); };
  return (
    <Screen footer={<><Row><T w={600} flex>{t.howFar}</T><T s={17} w={700} c={C.plum}>{km(far)}</T></Row><Chips>{FAR.map((m) => <Chip key={m} label={km(m)} on={far === m} onPress={() => setFar(m)} />)}</Chips><Btn label={t.seeOffers} disabled={!area && !here} onPress={save} /></>}>
      {me?.area ? <Header /> : <View style={{ height: 24 }} />}
      <Col gap={8}><T s={28} w={800} heading>{t.whereTitle}</T><T s={16} c={C.muted}>{t.whereText}</T></Col>
      <Btn kind="yellow" icon={here ? "check" : "send"} label={t.useLocation} onPress={async () => { const p = await whereAmI(); if (p) { setHere(p); setArea(null); } else toast(t.locationDenied); }} />
      <Field label={t.searchArea} placeholder={t.areaHint} value={text} onChangeText={setText} maxLength={60} />
      <Guard q={areas}>{(list) => (list.length ? <Col gap={10}>{list.map((a) => {
        const on = area === a.id;
        return <Pressable key={a.id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { setArea(a.id); setHere(null); }} style={{ borderRadius: 16, padding: 14, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: on ? C.plum : "transparent" }}><Row><Icon name="pin" /><Col flex><T s={16} w={600}>{a.name}</T><T s={14} c={C.muted}>{t.areaShops(a.city, a.shops)}</T></Col>{on ? <Icon name="check" /> : null}</Row></Pressable>;
      })}</Col> : <T c={C.muted}>{t.noArea}</T>)}</Guard>
    </Screen>
  );
}
