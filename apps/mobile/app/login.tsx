import type { Lang } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { PhoneField, phoneReady, type Phone } from "../src/PhoneField";
import { Btn, C, Chip, Chips, Col, Header, Logo, Row, Screen, T } from "../src/ui";

export default function Login() {
  const { t, appName, lang, setLang, config, loadConfig } = useApp();
  const { shop } = useLocalSearchParams<{ shop?: string }>();
  const [p, setP] = useState<Phone>({ phone: "", country: "" });
  const r = useRouter();
  const send = async () => {
    const res = await api.post<{ phone: string; resendInSec: number; testCode?: string | null }>("/auth/otp", { phone: p.phone.trim(), country: p.country || config!.phoneCountries[0]!.code });
    r.push({ pathname: "/otp", params: { phone: res.phone, wait: String(res.resendInSec), hint: res.testCode ?? "", shop: shop ?? "" } });
  };
  return (
    <Screen fill footer={<Col gap={10}><T s={14} w={600} c={C.muted}>{t.language}</T><Chips>{(["en", "ar"] as Lang[]).map((l) => <Chip key={l} label={l === "en" ? "English" : "العربية"} on={lang === l} onPress={() => void setLang(l)} />)}</Chips></Col>}>
      <Header />
      <Row gap={10}><Logo color={C.plum} /><T s={24} w={800}>{appName}</T></Row>
      <Col gap={6}><T s={28} w={800} heading>{t.yourPhone}</T><T s={16} c={C.muted}>{t.phoneText}</T></Col>
      {config ? (
        <>
          <PhoneField label={t.waNumber} value={p} onChange={setP} />
          <Btn label={t.sendCode} disabled={!phoneReady(p)} onPress={send} />
          <Pressable accessibilityRole="link" onPress={() => r.push("/terms")}><T s={13} c={C.muted}>{t.agree}</T></Pressable>
        </>
      ) : (
        <Col gap={12} style={{ padding: 16, borderRadius: 18, backgroundColor: C.lilac }}><T w={600}>{t.noServer}</T><Btn kind="outline" label={t.retry} onPress={loadConfig} /></Col>
      )}
    </Screen>
  );
}
