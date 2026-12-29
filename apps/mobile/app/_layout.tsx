import { Rubik_400Regular, Rubik_500Medium, Rubik_600SemiBold, Rubik_700Bold, Rubik_800ExtraBold, useFonts } from "@expo-google-fonts/rubik";
import { Stack, useRouter, useSegments, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import type { NotificationView } from "@daraj/shared";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api } from "../src/api";
import { AppProvider, useApp } from "../src/app-state";
import { askPush, pushChannels, registerPhone, sampleNotice, useTapped, watchPhone } from "../src/push";
import { Btn, C, Empty, forgetAll, Row, Screen, T, Toast } from "../src/ui";

void SplashScreen.preventAutoHideAsync();

const OPEN = ["", "index", "language", "welcome", "how", "login", "otp", "server", "terms"];
function Shell() {
  const { ready, config, t, me, demo, signOut, loadConfig, rtl, langChosen } = useApp();
  const seg = useSegments();
  const r = useRouter();
  const first = (seg[0] as string | undefined) ?? "";
  const lost = ready && !me && !OPEN.includes(first);
  useEffect(() => { if (ready) void SplashScreen.hideAsync(); }, [ready]);
  // Signed out, or the session was closed on the server.
  useEffect(() => { if (lost) { forgetAll(); r.replace(langChosen ? "/welcome" : "/language"); } }, [lost, r, langChosen]);
  // Push messages: channel names follow the language, and the server learns this phone's address once someone is signed in.
  useEffect(() => { if (ready) void pushChannels(t); }, [ready, t]);
  const who = me && !demo ? me.id : null;
  useEffect(() => { if (who) void registerPhone(); }, [who]);
  useEffect(() => watchPhone(() => {}), []);
  // Asked on the first main page, when it is clear what the messages are for.
  const main = !!me && (first === "(tabs)" || (first === "shop" && (seg as string[])[1] === "(tabs)"));
  const asked = useRef<string | null>(null);
  useEffect(() => {
    const as = demo ?? "real";
    if (!main || asked.current === as) return;
    asked.current = as;
    const timer = setTimeout(async () => {
      if ((await askPush()) !== "on" || !demo) return;
      const n = (await api.get<NotificationView[]>("/notifications").catch(() => []))[0];
      if (n) await sampleNotice({ title: n.title, body: n.body, link: n.link ?? "/notifications" }, 6, demo === "shop" ? "orders" : "deals");
    }, 1_200);
    return () => { clearTimeout(timer); };
  }, [main, demo]);
  const [started, setStarted] = useState(Infinity);
  // A tapped message opens its page, also when the tap started the app.
  const tapped = useTapped();
  const inside = !!me && !["index", ""].includes(first) && !OPEN.includes(first);
  useEffect(() => { if (inside) setStarted((x) => Math.min(x, Date.now())); }, [inside]);
  useEffect(() => {
    if (!tapped || !inside || started === Infinity) return;
    // Right after a start the first page is still being drawn. A page opened on top of it at that moment stays empty for a while.
    const i = setTimeout(() => { tapped.done(); r.push(tapped.link as Href); }, Math.max(0, started + 1_500 - Date.now()));
    return () => clearTimeout(i);
  }, [tapped?.link, inside, started]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.ink }} />;
  if (config?.maintenance && !demo) return <Screen><Empty icon="clock" title={t.offline}><Btn label={t.retry} onPress={loadConfig} style={{ minWidth: 200 }} /></Empty></Screen>;
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={["welcome"].includes(first) ? "light" : "dark"} />
      {demo ? (
        <SafeAreaView edges={["top"]} style={{ backgroundColor: C.yellow }}>
          <Row style={{ paddingHorizontal: 20, minHeight: 44 }}><T s={13} w={600} flex lines={1}>{t.previewBar}</T><Pressable accessibilityRole="button" hitSlop={10} onPress={async () => { await signOut(); forgetAll(); r.dismissAll(); r.replace("/welcome"); }}><T s={13} w={700} c={C.plum}>{t.close}</T></Pressable></Row>
        </SafeAreaView>
      ) : null}
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: rtl ? "slide_from_left" : "slide_from_right", gestureEnabled: true }}>
          <Stack.Screen name="index" options={{ animation: "none" }} />
          <Stack.Screen name="(tabs)" options={{ animation: "fade", gestureEnabled: false }} />
          <Stack.Screen name="shop/(tabs)" options={{ animation: "fade", gestureEnabled: false }} />
          <Stack.Screen name="order/[id]/done" options={{ gestureEnabled: false }} />
        </Stack>
        <Toast />
      </View>
    </View>
  );
}
export default function Layout() {
  const [fonts, err] = useFonts({ Rubik_400Regular, Rubik_500Medium, Rubik_600SemiBold, Rubik_700Bold, Rubik_800ExtraBold });
  if (!fonts && !err) return null;
  return <SafeAreaProvider><AppProvider><Shell /></AppProvider></SafeAreaProvider>;
}
