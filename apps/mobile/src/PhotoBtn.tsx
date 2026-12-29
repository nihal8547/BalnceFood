import { useState } from "react";
import { ActivityIndicator, Pressable } from "react-native";
import { api } from "./api";
import { useApp } from "./app-state";
import { pickPhoto } from "./device";
import { C, Icon, Row, T } from "./ui";

export function PhotoBtn({ kind, label, done, onDone }: { kind: "shop" | "complaint"; label: string; done: boolean; onDone: (id: string) => void }) {
  const { t, fail } = useApp();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    try {
      const p = await pickPhoto();
      if (!p) return;
      setBusy(true);
      onDone((await api.upload(kind, p)).id);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={go} style={{ minHeight: 88, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: done ? C.green : C.border, justifyContent: "center" }}>{busy ? <ActivityIndicator color={C.plum} /> : <Row gap={10} style={{ justifyContent: "center" }}><Icon name={done ? "check" : "camera"} color={done ? C.green : C.plum} /><T s={16} w={600} c={done ? C.green : C.plum}>{done ? t.photoAdded : label}</T></Row>}</Pressable>;
}
