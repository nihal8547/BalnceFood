import type { OfferCard, ShopKind } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useApp } from "../src/app-state";
import { Card, Empty, Guard, Header, NavRow, OfferRow, Screen, useData } from "../src/ui";

type Saved = { id: string; name: string; area: string; kind: ShopKind; distanceLabel: string | null; offer: OfferCard | null };
export default function SavedShops() {
  const { t } = useApp();
  const r = useRouter();
  const q = useData<Saved[]>("/saved-shops");
  return <Screen refresh={q.reload}><Header title={t.savedShops} /><Guard q={q}>{(l) => (l.length ? <>{l.map((s) => <Card key={s.id} gap={4} style={{ padding: 8 }}><Card style={{ padding: 8 }}><NavRow icon="shop" title={s.name} sub={[t.kind[s.kind], s.area, s.distanceLabel].filter(Boolean).join(" · ")} onPress={() => r.push(`/store/${s.id}`)} /></Card>{s.offer ? <OfferRow o={s.offer} /> : null}</Card>)}</> : <Empty icon="heart" title={t.noSaved} text={t.noSavedText} />)}</Guard></Screen>;
}
