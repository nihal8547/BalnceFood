import { useRouter, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { Btn, C, Food, Logo, Row, Sheet, T } from "../src/ui";

const BARS = [[3200, 1, C.plumDark, "cake"], [2800, 0.76, C.plum, "kabsa"], [2400, 0.52, C.plumMid, "tamees"], [2000, 0.29, C.yellow, "fatayer"]] as const;
export default function Welcome() {
  const { t, money, appName, config, startDemo, lang, setLang } = useApp();
  const r = useRouter();
  const { height, width } = useWindowDimensions();
  const [demo, setDemo] = useState(false);
  const tall = Math.min(290, Math.max(130, height - 530));
  const art = Math.min(84, width / 5);
  const go = async (as: "customer" | "shop") => { await startDemo(as); setDemo(false); r.replace((as === "shop" ? "/shop" : "/home") as Href); };
  return (
    <View style={{ flex: 1, backgroundColor: C.yellow }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.ink }}>
        <View style={{ paddingHorizontal: 24, paddingTop: 16, gap: 14 }}>
          <Row gap={10}><Logo /><T s={26} w={800} c="#FFFFFF" flex>{appName}</T><Pressable accessibilityRole="button" onPress={() => setLang(lang === "ar" ? "en" : "ar")} hitSlop={12}><T w={600} c={C.yellow}>{lang === "ar" ? "English" : "العربية"}</T></Pressable></Row>
          <T s={36} w={800} c="#FFFFFF" lh={1.2} heading>{t.welcomeTitle}</T>
          <T s={17} c={C.onDark}>{t.welcomeText}</T>
        </View>
        <View style={{ flex: 1 }} />
        <Row gap={0} align="flex-end">
          {BARS.map(([p, h, bg, icon]) => (
            <View key={icon} style={{ flex: 1, alignItems: "center" }}><Food icon={icon} size={art} /><View style={{ width: "100%", height: tall * h, marginTop: -8, paddingTop: 14, backgroundColor: bg }}><T s={18} w={800} c={bg === C.yellow ? C.ink : "#FFFFFF"} center lines={1}>{money(p)}</T></View></View>
          ))}
        </Row>
      </SafeAreaView>
      <SafeAreaView edges={["bottom"]} style={{ backgroundColor: C.yellow }}>
        <View style={{ paddingHorizontal: 24, paddingTop: 14, paddingBottom: 8, gap: 2 }}>
          <Btn label={t.start} onPress={() => r.push("/how")} />
          <Row gap={0}><Btn kind="ghost" flex={1} label={t.ownShop} onPress={() => r.push({ pathname: "/login", params: { shop: "1" } })} />{!api.base() || config?.testOtp ? <Btn kind="ghost" flex={1} label={t.previewStart} onPress={() => setDemo(true)} /> : null}</Row>
        </View>
      </SafeAreaView>
      <Sheet open={demo} onClose={() => setDemo(false)} title={t.previewStart} text={t.previewBar}><Btn kind="yellow" icon="user" label={t.asCustomer} onPress={() => go("customer")} /><Btn icon="shop" label={t.asShop} onPress={() => go("shop")} /></Sheet>
    </View>
  );
}
