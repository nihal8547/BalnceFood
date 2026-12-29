import { Rubik_400Regular, Rubik_500Medium, Rubik_600SemiBold, Rubik_700Bold, Rubik_800ExtraBold, useFonts } from "@expo-google-fonts/rubik";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AppProvider, useApp } from "../src/app-state";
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
