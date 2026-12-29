import type { Lang } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useApp } from "../src/app-state";
import { Btn, C, font, Logo, Screen, T } from "../src/ui";

export default function Language() {
  const { lang, setLang } = useApp();
  const [pick, setPick] = useState<Lang>(lang);
  const r = useRouter();
  const Option = ({ l, name, sub }: { l: Lang; name: string; sub: string }) => (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: pick === l }} onPress={() => setPick(l)} style={{ borderRadius: 18, padding: 20, backgroundColor: pick === l ? C.yellow : C.plumDark, gap: 2 }}>
      <T s={22} w={700} center c={pick === l ? C.ink : "#FFFFFF"} style={{ fontFamily: font(700) }}>{name}</T><T s={14} center c={pick === l ? C.ink : C.onDarkMuted}>{sub}</T>
    </Pressable>
  );
  return (
    <Screen bg={C.ink} fill footer={<Btn kind="yellow" label={pick === "ar" ? "متابعة" : "Continue"} onPress={async () => { await setLang(pick); r.replace("/"); }} />}>
      <View style={{ flex: 1, justifyContent: "center", gap: 16 }}>
        <View style={{ alignItems: "center", gap: 18, paddingBottom: 12 }}><Logo size={72} /><T s={22} w={700} c="#FFFFFF" center>{"Choose your language\nاختر لغتك"}</T></View>
        <Option l="en" name="English" sub="Use the app in English" />
        <Option l="ar" name="العربية" sub="استخدم التطبيق بالعربية" />
      </View>
    </Screen>
  );
}
