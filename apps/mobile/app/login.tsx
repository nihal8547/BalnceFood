import type { Lang } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { Btn, C, Chip, Chips, Col, Field, Header, Logo, ltr, Row, Screen, T } from "../src/ui";

export default function Login() {
  const { t, market, appName, lang, setLang, config } = useApp();
  const { shop } = useLocalSearchParams<{ shop?: string }>();
  const [phone, setPhone] = useState("");
  const r = useRouter();
  const send = async () => {
    const res = await api.post<{ phone: string; resendInSec: number; testCode?: string | null }>("/auth/otp", { phone: `+${market.dial}${phone.replace(/\D/g, "")}` });
    r.push({ pathname: "/otp", params: { phone: res.phone, wait: String(res.resendInSec), hint: res.testCode ?? "", shop: shop ?? "" } });
  };
  return (
    <Screen fill footer={<Col gap={10}><T s={14} w={600} c={C.muted}>{t.language}</T><Chips>{(["en", "ar"] as Lang[]).map((l) => <Chip key={l} label={l === "en" ? "English" : "العربية"} on={lang === l} onPress={() => void setLang(l)} />)}</Chips></Col>}>
      <Header />
      <Row gap={10}><Logo color={C.plum} /><T s={24} w={800}>{appName}</T></Row>
      <Col gap={6}><T s={28} w={800} heading>{t.yourPhone}</T><T s={16} c={C.muted}>{t.phoneText}</T></Col>
      {!api.base() || !config ? (
        <Col gap={12} style={{ padding: 16, borderRadius: 18, backgroundColor: C.lilac }}><T w={600}>{api.base() ? t.noServer : t.serverNone}</T><Btn kind="outline" label={t.server} onPress={() => r.push("/server")} /></Col>
      ) : (
        <>
          <Col gap={6}>
            <T s={14} w={600}>{t.mobile}</T>
            {/* A phone number is written left to right in both languages. */}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ height: 52, borderRadius: 14, paddingHorizontal: 14, justifyContent: "center", backgroundColor: C.lilac }}><T s={16} w={600}>{ltr(`+${market.dial}`)}</T></View>
              <Field ltrText style={{ flex: 1 }} accessibilityLabel={t.mobile} value={phone} onChangeText={setPhone} placeholder={ltr(market.phoneExample)} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={16} />
            </View>
          </Col>
          <Btn label={t.sendCode} disabled={phone.replace(/\D/g, "").length < 6} onPress={send} />
          <Pressable accessibilityRole="link" onPress={() => r.push("/terms")}><T s={13} c={C.muted}>{t.agree}</T></Pressable>
          {config.testOtp ? <Btn kind="ghost" label={t.server} onPress={() => r.push("/server")} /> : null}
        </>
      )}
    </Screen>
  );
}
