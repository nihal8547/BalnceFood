import { useState } from "react";
import { Pressable } from "react-native";
import { useApp } from "./app-state";
import { Btn, C, Col, Row, Sheet, Stepper, T } from "./ui";

export const showTime = (hm: string, ar: boolean) => { const [h = 0, m = 0] = hm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? (ar ? "ص" : "am") : ar ? "م" : "pm"}`; };
/** Takes a time of day as HH:MM. */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { t, lang } = useApp();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const move = (min: number) => setDraft((d) => { const [h = 0, m = 0] = d.split(":").map(Number); const x = (h * 60 + m + min + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; });
  const text = showTime(value, lang === "ar");
  return (
    <Col flex gap={6}>
      <T s={14} w={600}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${text}`} onPress={() => { setDraft(value); setOpen(true); }} style={{ minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: C.border, backgroundColor: "#FFFFFF", paddingHorizontal: 14, justifyContent: "center" }}><T s={16}>{text}</T></Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <T s={40} w={800} center>{showTime(draft, lang === "ar")}</T>
        <Row style={{ justifyContent: "center" }}><Stepper big value={t.hours(1)} onMinus={() => move(-60)} onPlus={() => move(60)} minusLabel={`−${t.hours(1)}`} plusLabel={`+${t.hours(1)}`} /></Row>
        <Row style={{ justifyContent: "center" }}><Stepper big value={t.minutes(5)} onMinus={() => move(-5)} onPlus={() => move(5)} minusLabel={`−${t.minutes(5)}`} plusLabel={`+${t.minutes(5)}`} /></Row>
        <Btn label={t.save} onPress={() => { onChange(draft); setOpen(false); }} />
      </Sheet>
    </Col>
  );
}
