import type { AuthTokens } from "@daraj/shared";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useRef, useState } from "react";
import { Platform, Pressable, TextInput, View, type TextInputInstance } from "react-native";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { Btn, C, Card, Col, forgetAll, Header, ltr, mmss, Row, Screen, T, useCountdown } from "../src/ui";
import { startPage } from "../src/where";

export default function Otp() {
  const { t, signIn, startDemo, fail, rtl } = useApp();
  const p = useLocalSearchParams<{ phone: string; wait: string; hint: string; shop: string }>();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState({ at: Date.now(), wait: Number(p.wait) || 0, hint: p.hint });
  const left = useCountdown(sent.wait, sent.at) ?? 0;
  const input = useRef<TextInputInstance>(null);
  const busy = useRef(false);
  const r = useRouter();
  const check = async (c: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await api.post<{ tokens: AuthTokens }>("/auth/verify", { phone: p.phone, code: c });
      if (!api.base()) {
        // This build has no server, so signing in opens the preview.
        await startDemo(p.shop ? "shop" : "customer");
        if (r.canDismiss()) r.dismissAll();
        return r.replace((p.shop ? "/shop" : "/home") as Href);
      }
      forgetAll();
      const me = await signIn(res.tokens);
      if (r.canDismiss()) r.dismissAll();
      const next = p.shop && !me?.shop ? "/shop/register" : startPage(me, true);
      r.replace((me && !me.name ? `/name?next=${encodeURIComponent(p.shop ? "/shop/register" : "/location")}` : next) as Href);
    } catch (e) {
      setCode("");
      fail(e);
    } finally {
      busy.current = false;
    }
  };
  return (
    <Screen gap={20}>
      <Header />
      <Col gap={6}><T s={28} w={800} heading>{t.enterCode}</T><T s={16} c={C.muted}>{t.sentTo(ltr(p.phone))}</T><Pressable accessibilityRole="button" hitSlop={12} onPress={() => (r.canGoBack() ? r.back() : r.replace({ pathname: "/login", params: { shop: p.shop } }))} style={{ alignSelf: rtl ? "flex-end" : "flex-start" }}><T w={600} c={C.plum}>{t.changeNumber}</T></Pressable></Col>
      <Pressable accessible={false} onPress={() => input.current?.focus()}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={{ flex: 1, height: 62, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: i === code.length ? 2 : 1.5, borderColor: i === code.length ? C.plum : C.border, justifyContent: "center" }}><T s={24} w={700} center>{code[i] ?? ""}</T></View>)}
        </View>
        {/* One real field sits over the six boxes, so paste and autofill work. */}
        <TextInput ref={input} autoFocus caretHidden accessibilityLabel={t.enterCode} value={code} keyboardType="number-pad" inputMode="numeric" autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"} textContentType="oneTimeCode" maxLength={6}
          onChangeText={(v) => { const c = v.replace(/\D/g, "").slice(0, 6); setCode(c); if (c.length === 6) void check(c); }} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, opacity: 0.02, color: "transparent" }} />
      </Pressable>
      <Btn label={t.confirm} disabled={code.length < 6} onPress={() => check(code)} />
      <Row gap={6} wrap><T c={C.muted}>{t.noCode}</T>
        <Pressable accessibilityRole="button" disabled={left > 0} hitSlop={12} onPress={async () => {
          try { const res = await api.post<{ resendInSec: number; testCode?: string | null }>("/auth/otp", { phone: p.phone }); setSent({ at: Date.now(), wait: res.resendInSec, hint: res.testCode ?? "" }); } catch (e) { fail(e); }
        }}><T w={600} c={left ? C.ink : C.plum}>{left ? t.resendIn(mmss(left)) : t.resend}</T></Pressable></Row>
      {sent.hint ? <Card tone="yellow"><T w={600}>{t.testCode(ltr(sent.hint))}</T></Card> : null}
    </Screen>
  );
}
