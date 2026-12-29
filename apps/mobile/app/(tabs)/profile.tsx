import type { Lang } from "@daraj/shared";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useApp } from "../../src/app-state";
import { Btn, C, Card, Chip, Chips, Col, forgetAll, ltr, NavRow, Row, Screen, Sheet, T } from "../../src/ui";

export function LanguageCard() {
  const { t, lang, setLang } = useApp();
  return <Card><T w={600}>{t.language}</T><Chips>{(["en", "ar"] as Lang[]).map((l) => <Chip key={l} bg={C.bg} label={l === "en" ? "English" : "العربية"} on={lang === l} onPress={() => void setLang(l)} />)}</Chips></Card>;
}
export function LogOut() {
  const { t, signOut } = useApp();
  const [ask, setAsk] = useState(false);
  const r = useRouter();
  return <><Btn kind="danger" label={t.logOut} onPress={() => setAsk(true)} /><Sheet open={ask} onClose={() => setAsk(false)} title={t.logOutAsk}><Btn label={t.logOut} onPress={async () => { await signOut(); forgetAll(); setAsk(false); if (r.canDismiss()) r.dismissAll(); r.replace("/welcome"); }} /><Btn kind="outline" label={t.cancel} onPress={() => setAsk(false)} /></Sheet></>;
}
export default function Profile() {
  const { t, me, money, appName, loadMe } = useApp();
  const r = useRouter();
  useFocusEffect(useCallback(() => { void loadMe(); }, [loadMe]));
  if (!me) return null;
  const shopPage: Href = !me.shop ? "/shop/register" : me.shop.status !== "approved" ? "/shop/pending" : me.shop.isOwner ? "/shop" : "/shop/orders";
  return (
    <Screen tabs refresh={loadMe}>
      <T s={21} w={700} heading>{t.profile}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={t.yourName} onPress={() => r.push("/name?next=/profile")}><Row gap={14}><View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: C.plum, justifyContent: "center" }}><T s={24} w={700} c="#FFFFFF" center>{(me.name ?? "?").slice(0, 1).toUpperCase()}</T></View><Col flex><T s={20} w={700}>{me.name}</T><T c={C.muted}>{ltr(me.phone)}</T></Col></Row></Pressable>
      <Card tone="yellow" gap={2} style={{ padding: 20 }}><T w={600}>{t.savedSoFar(appName)}</T><T s={38} w={800}>{money(me.savedTotal)}</T><T>{t.acrossOrders(me.orderCount)}</T></Card>
      <Card gap={2}>
        <NavRow icon="heart" title={t.savedShops} onPress={() => r.push("/saved")} />
        <NavRow icon="bell" title={t.alerts} onPress={() => r.push("/alerts")} />
        <NavRow icon="pin" title={t.changeLocation} onPress={() => r.push("/location")} />
        <NavRow icon="shop" title={me.shop ? t.toShop : t.addShop} onPress={() => r.push(shopPage)} />
        <NavRow icon="help" title={t.helpComplaints} onPress={() => r.push("/help")} />
        <NavRow icon="doc" title={t.terms} onPress={() => r.push("/terms")} />
      </Card>
      <LanguageCard />
      <LogOut />
    </Screen>
  );
}
