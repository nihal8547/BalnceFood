import type { Me } from "@daraj/shared";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useState } from "react";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { Btn, C, Col, Field, Screen, T } from "../src/ui";

export default function Name() {
  const { t, setMe, me } = useApp();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [name, setName] = useState(me?.name ?? "");
  const r = useRouter();
  const save = async () => { setMe(await api.patch<Me>("/me", { name: name.trim() })); r.replace((next || "/location") as Href); };
  return (
    <Screen footer={<Btn label={t.continue} disabled={!name.trim()} onPress={save} />}>
      <Col gap={6} style={{ paddingTop: 40 }}><T s={28} w={800} heading>{t.yourName}</T><T s={16} c={C.muted}>{t.nameText}</T></Col>
      <Field autoFocus accessibilityLabel={t.nameHint} placeholder={t.nameHint} value={name} onChangeText={setName} maxLength={60} autoComplete="given-name" />
    </Screen>
  );
}
