import type { PhoneCountry } from "@daraj/shared";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useApp } from "./app-state";
import { C, Col, Field, Icon, ltr, Row, Sheet, T } from "./ui";

export type Phone = { phone: string; country: string };
export const phoneReady = (p: Phone) => p.phone.replace(/\D/g, "").length >= 6;

/** A WhatsApp number with its country. The server checks the number and writes it in full. */
export function PhoneField({ label, value, onChange }: { label: string; value: Phone; onChange: (p: Phone) => void }) {
  const { t, config, rtl } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const list = config?.phoneCountries ?? [];
  const now = list.find((c) => c.code === value.country) ?? list[0];
  const find = q.trim().toLowerCase().replace(/^\+/, "");
  const shown = find ? list.filter((c) => c.name.toLowerCase().includes(find) || c.dial.startsWith(find) || c.code.toLowerCase() === find) : list;
  const close = () => { setOpen(false); setQ(""); };
  const pick = (c: PhoneCountry) => { onChange({ ...value, country: c.code }); close(); };
  if (!now) return null;
  return (
    <Col gap={6}>
      <T s={14} w={600}>{label}</T>
      {/* A phone number is written left to right in both languages. */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t.country}: ${now.name} +${now.dial}`} onPress={() => setOpen(true)} style={{ minHeight: 52, borderRadius: 14, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.lilac }}>
          <T s={20} lh={1.3}>{now.flag}</T><T s={16} w={600}>{ltr(`+${now.dial}`)}</T><View style={{ transform: [{ rotate: rtl ? "-90deg" : "90deg" }] }}><Icon name="chevron" size={14} color={C.ink} /></View>
        </Pressable>
        <Field ltrText style={{ flex: 1 }} accessibilityLabel={label} value={value.phone} onChangeText={(phone) => onChange({ ...value, phone })} placeholder={ltr(now.example)} keyboardType="phone-pad" autoComplete="tel-national" textContentType="telephoneNumber" maxLength={20} />
      </View>
      <Sheet open={open} onClose={close} title={t.country}>
        <Field accessibilityLabel={t.countrySearch} placeholder={t.countrySearch} value={q} onChangeText={setQ} autoCorrect={false} maxLength={40} />
        <View style={{ borderRadius: 18, backgroundColor: "#FFFFFF", paddingHorizontal: 14, minHeight: 260 }}>
          {shown.map((c, i) => (
            <Pressable key={c.code} accessibilityRole="radio" accessibilityState={{ checked: c.code === now.code }} accessibilityLabel={`${c.name} +${c.dial}`} onPress={() => pick(c)} style={{ minHeight: 52, justifyContent: "center", borderTopWidth: i ? 1 : 0, borderColor: C.line }}>
              <Row gap={12}><T s={22} lh={1.3}>{c.flag}</T><T s={16} w={c.code === now.code ? 700 : 400} flex lines={1}>{c.name}</T><T s={15} c={C.muted}>{ltr(`+${c.dial}`)}</T>{c.code === now.code ? <Icon name="check" size={20} /> : null}</Row>
            </Pressable>
          ))}
          {shown.length ? null : <T c={C.muted} style={{ paddingVertical: 18 }}>{t.countryNone}</T>}
        </View>
      </Sheet>
    </Col>
  );
}
