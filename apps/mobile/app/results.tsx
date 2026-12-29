import type { OfferCard } from "@daraj/shared";
import { useLocalSearchParams } from "expo-router";
import { useApp } from "../src/app-state";
import { Col, Empty, Guard, Header, OfferRow, Screen, useData } from "../src/ui";

export default function Results() {
  const { q } = useLocalSearchParams<{ q: string }>();
  const { t } = useApp();
  const d = useData<OfferCard[]>(`/offers?${q ?? ""}`, 60);
  return <Screen refresh={d.reload}><Header title={t.results} /><Guard q={d}>{(l) => (l.length ? <Col gap={12}>{l.map((o) => <OfferRow key={o.id} o={o} />)}</Col> : <Empty icon="search" title={t.noMatch} />)}</Guard></Screen>;
}
