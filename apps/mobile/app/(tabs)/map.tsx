import type { OfferCard } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "../../src/app-state";
import { whereAmI } from "../../src/device";
import { MapFrame, type MapHandle } from "../../src/MapFrame";
import { C, Guard, Icon, IconBtn, OfferRow, Row, T, useData } from "../../src/ui";

export default function MapPage() {
  const { t, money, config, toast } = useApp();
  const r = useRouter();
  const q = useData<OfferCard[]>("/offers?radiusM=10000", 60);
  const [pick, setPick] = useState<string | null>(null);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const map = useRef<MapHandle>(null);
  const list = q.data;
  const chosen = list?.find((o) => o.id === pick) ?? list?.[0];
  const state = useMemo(() => ({ pins: (list ?? []).map((o) => ({ id: o.id, label: money(o.price), lat: o.shop.lat, lng: o.shop.lng, on: o.id === chosen?.id })), me }), [list, chosen?.id, me, money]);
  return (
    <View style={{ flex: 1, backgroundColor: C.lilac }}>
      <Guard q={q}>{() => <MapFrame ref={map} state={state} tiles={config?.mapTiles ?? ""} credit={config?.mapAttribution ?? ""} onPin={setPick} />}</Guard>
      <SafeAreaView edges={["top"]} pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: 0, padding: 16 }}><Row gap={10}><Pressable accessibilityRole="search" onPress={() => r.push("/search")} style={{ flex: 1, height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: "#FFFFFF", justifyContent: "center" }}><Row gap={10}><Icon name="search" size={20} color={C.muted} /><T c={C.muted} flex lines={1}>{t.searchHint}</T></Row></Pressable><IconBtn name="filter" label={t.filter} onPress={() => r.push("/search")} size={48} /></Row></SafeAreaView>
      <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, bottom: 16, gap: 10 }}>
        <Row style={{ justifyContent: "flex-end" }}><IconBtn name="send" label={t.useLocation} onPress={async () => { const p = await whereAmI(); if (p) { setMe(p); map.current?.go(p.lat, p.lng); } else toast(t.locationDenied); }} /></Row>
        {chosen ? <OfferRow o={chosen} /> : null}
      </View>
    </View>
  );
}
