import type { ShopOrderRow } from "@daraj/shared";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useIsFocused, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "../../src/api";
import { useApp } from "../../src/app-state";
import { Btn, C, Header, Icon, Screen, T } from "../../src/ui";

export default function Check() {
  const { t, fail } = useApp();
  const r = useRouter();
  const [cam, askCam] = useCameraPermissions();
  const [code, setCode] = useState("");
  const busy = useRef(false);
  const here = useIsFocused();
  const check = async (b: { code?: string; qr?: string }) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const o = await api.post<ShopOrderRow>("/my-shop/check", b);
      r.push({ pathname: "/shop/handover/[id]", params: { id: o.id, o: JSON.stringify(o) } });
      setCode("");
    } catch (e) { fail(e); setCode(""); } finally { setTimeout(() => { busy.current = false; }, 1500); }
  };
  const Key = ({ k }: { k: string }) => <Pressable accessibilityRole="button" accessibilityLabel={k === "x" ? t.clearDigit : k} disabled={!k} onPress={() => setCode((c) => (k === "x" ? c.slice(0, -1) : (c + k).slice(0, 4)))} style={({ pressed }) => ({ flex: 1, height: 54, borderRadius: 14, backgroundColor: k && k !== "x" ? "#FFFFFF" : "transparent", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>{k === "x" ? <Icon name="x" color={C.ink} /> : <T s={24} w={600} center>{k}</T>}</Pressable>;
  const edge = { position: "absolute", width: 34, height: 34, borderColor: C.yellow } as const;
  return (
    <Screen footer={<Btn label={t.check} disabled={code.length < 4} onPress={() => check({ code })} />}>
      <Header title={t.checkCode} />
      <View style={{ height: 230, borderRadius: 22, backgroundColor: C.ink, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: 14 }}>
        {cam?.granted && here ? <CameraView style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={(e) => void check({ qr: e.data })} /> : null}
        <View style={{ width: 126, height: 126, justifyContent: "center" }}>
          <View style={[edge, { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 12 }]} /><View style={[edge, { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 12 }]} /><View style={[edge, { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 12 }]} /><View style={[edge, { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 12 }]} />
          <View style={{ height: 4, marginHorizontal: 14, borderRadius: 2, backgroundColor: C.yellow }} />
        </View>
        {cam?.granted ? <View style={{ backgroundColor: "rgba(46,15,43,0.75)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5 }}><T s={14} c="#FFFFFF" center>{t.pointQr}</T></View> : <Pressable accessibilityRole="button" onPress={() => void askCam()} style={{ minHeight: 44, justifyContent: "center" }}><T w={700} c={C.yellow} center>{t.allowCamera}</T></Pressable>}
      </View>
      <T s={14} w={600} c={C.muted} center>{t.orType}</T>
      <View style={{ flexDirection: "row", gap: 10, justifyContent: "center" }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 58, height: 60, borderRadius: 14, borderWidth: 2, borderColor: code.length >= i ? C.plum : C.line, backgroundColor: "#FFFFFF", justifyContent: "center" }}><T s={25} w={700} center>{code[i] ?? ""}</T></View>)}</View>
      <View style={{ gap: 8 }}>{[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "x"]].map((row, i) => <View key={i} style={{ flexDirection: "row", gap: 8 }}>{row.map((k, j) => <Key key={j} k={k} />)}</View>)}</View>
    </Screen>
  );
}
