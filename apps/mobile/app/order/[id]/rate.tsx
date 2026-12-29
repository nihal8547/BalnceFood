import { RATING_TAGS, type OrderView, type RatingTag } from "@daraj/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable } from "react-native";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Btn, C, Chip, Chips, Field, FoodTile, Guard, Header, Icon, Row, Screen, T, useBack, useData } from "../../../src/ui";

export default function Rate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, toast } = useApp();
  const r = useRouter();
  const back = useBack("/orders");
  const q = useData<OrderView>(`/orders/${id}`);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<RatingTag[]>([]);
  const [text, setText] = useState("");
  return (
    <Screen gap={20} footer={q.data ? <><Btn label={t.sendRating} disabled={!stars || !q.data.canRate} onPress={async () => { await api.post(`/orders/${id}/rating`, { stars, tags, text: text.trim() }); toast(t.thanks); back(); }} />{q.data.canComplain ? <Btn kind="ghost" label={t.hadProblem} onPress={() => r.replace(`/order/${id}/help`)} /> : null}</> : null}>
      <Header />
      <Guard q={q}>{(o) => <>
        <FoodTile icon={o.offer.icon} size={92} alone /><T s={25} w={700} heading>{t.rateTitle(o.offer.title)}</T>
        <Row gap={6} style={{ justifyContent: "space-between" }}>{[1, 2, 3, 4, 5].map((n) => <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: stars === n }} accessibilityLabel={t.stars(n)} onPress={() => setStars(n)} style={{ width: 56, height: 52, alignItems: "center", justifyContent: "center" }}><Icon name="star" size={42} color={n <= stars ? C.ink : C.border} fill={n <= stars ? C.yellow : undefined} /></Pressable>)}</Row>
        <T s={16} w={600}>{t.liked}</T>
        <Chips>{RATING_TAGS.map((g) => <Chip key={g} label={t.tags[g]} on={tags.includes(g)} onPress={() => setTags(tags.includes(g) ? tags.filter((x) => x !== g) : [...tags, g])} />)}</Chips>
        <Field multiline label={t.anythingElse} value={text} onChangeText={setText} maxLength={500} />
      </>}</Guard>
    </Screen>
  );
}
