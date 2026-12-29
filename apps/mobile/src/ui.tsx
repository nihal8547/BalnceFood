import { FOOD_ART, ICONS, LOGO_PATH, colors as C, type FoodIcon, type OfferCard, type StepView } from "@daraj/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ScrollViewInstance, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path, SvgXml } from "react-native-svg";
import { api, ApiFail } from "./api";
import { useApp } from "./app-state";

export { C };
export type IconName = keyof typeof ICONS;
type W = 400 | 500 | 600 | 700 | 800;
export const font = (w: W) => ({ 400: "Rubik_400Regular", 500: "Rubik_500Medium", 600: "Rubik_600SemiBold", 700: "Rubik_700Bold", 800: "Rubik_800ExtraBold" })[w];
/** Keeps phone numbers and codes left to right inside Arabic text. */
export const ltr = (s: string) => `\u2066${s}\u2069`;

/* ---------- text and layout that follow the reading direction ---------- */
export function useDir() {
  const { rtl } = useApp();
  return { rtl, start: (rtl ? "flex-end" : "flex-start") as "flex-end" | "flex-start", row: (rtl ? "row-reverse" : "row") as "row-reverse" | "row", text: { textAlign: rtl ? "right" : "left", writingDirection: rtl ? "rtl" : "ltr" } as TextStyle };
}
type TProps = { s?: number; w?: W; c?: string; center?: boolean; strike?: boolean; lh?: number; lines?: number; flex?: boolean; heading?: boolean; style?: StyleProp<TextStyle>; children: ReactNode };
// Arabic letters reach lower than Latin ones, and Android cuts off whatever leaves the line.
export function T({ s = 15, w = 400, c = C.ink, center, strike, lh, lines, flex, heading, style, children }: TProps) {
  const d = useDir();
  return (
    <Text accessibilityRole={heading ? "header" : undefined} numberOfLines={lines} maxFontSizeMultiplier={1.4}
      style={[{ fontFamily: font(w), fontSize: s, lineHeight: Math.round(s * Math.max(lh ?? (s > 20 ? 1.25 : 1.4), d.rtl && !(typeof children === "number" || (typeof children === "string" && !/[\u0600-\u06FF]/.test(children))) ? 1.5 : 0)), color: c }, d.text, center && { textAlign: "center" }, strike && { textDecorationLine: "line-through" }, flex && { flex: 1 }, style]}>
      {children}
    </Text>
  );
}
export function Row({ gap = 12, align = "center", wrap, style, children }: { gap?: number; align?: ViewStyle["alignItems"]; wrap?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const d = useDir();
  return <View style={[{ flexDirection: d.row, alignItems: align, gap }, wrap && { flexWrap: "wrap" }, style]}>{children}</View>;
}
export const Col = ({ gap = 0, flex, style, children }: { gap?: number; flex?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) => <View style={[{ gap }, flex && { flex: 1, minWidth: 0 }, style]}>{children}</View>;
export const Line = ({ dash }: { dash?: boolean }) => <View style={dash ? { borderTopWidth: 1.5, borderStyle: "dashed", borderColor: C.line } : { height: 1, backgroundColor: C.line }} />;
export const Card = ({ gap = 12, tone = "white", style, children }: { gap?: number; tone?: "white" | "lilac" | "ink" | "yellow" | "plum"; style?: StyleProp<ViewStyle>; children: ReactNode }) => (
  <View style={[{ gap, borderRadius: 18, padding: 16, backgroundColor: { white: "#FFFFFF", lilac: C.lilac, ink: C.ink, yellow: C.yellow, plum: C.plum }[tone] }, style]}>{children}</View>
);

/* ---------- pictures ---------- */
/** A picture that stands alone in a column starts at the reading side. */
const useSide = (alone?: boolean) => { const d = useDir(); return alone ? d.start : ("auto" as const); };
/** A row that scrolls sideways and starts from the reading side. */
export function SideScroll({ children, gap = 8, bleed }: { children: ReactNode; gap?: number; bleed?: boolean }) {
  const { rtl } = useApp();
  const ref = useRef<ScrollViewInstance>(null);
  const settled = useRef<boolean | null>(null);
  const settle = () => { if (settled.current === rtl) return; settled.current = rtl; if (rtl) ref.current?.scrollToEnd({ animated: false }); else ref.current?.scrollTo({ x: 0, animated: false }); };
  return <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={settle} onLayout={settle} style={bleed ? { marginHorizontal: -20 } : null} contentContainerStyle={{ paddingHorizontal: bleed ? 20 : 0, flexGrow: 1 }}><Row gap={gap} style={{ flexGrow: 1 }}>{children}</Row></ScrollView>;
}
const MIRROR: IconName[] = ["chevron", "back", "send"];
export function Icon({ name, size = 22, color = C.plum, fill }: { name: IconName; size?: number; color?: string; fill?: string }) {
  const { rtl } = useApp();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? "none"} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={rtl && MIRROR.includes(name) ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Path d={ICONS[name]} />
    </Svg>
  );
}
export const Food = ({ icon, size = 60 }: { icon: FoodIcon; size?: number }) => <SvgXml xml={`<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">${FOOD_ART[icon]}</svg>`} width={size} height={size} />;
export const FoodTile = ({ icon, size = 64, tone = C.lilac, alone }: { icon: FoodIcon; size?: number; tone?: string; alone?: boolean }) => (
  <View style={{ alignSelf: useSide(alone), width: size, height: size, borderRadius: size > 80 ? 18 : 14, backgroundColor: tone, alignItems: "center", justifyContent: "center" }}><Food icon={icon} size={size * 0.74} /></View>
);
export const Logo = ({ size = 30, color = C.yellow }: { size?: number; color?: string }) => <Svg width={size} height={size} viewBox="0 0 40 40"><Path d={LOGO_PATH} fill={color} /></Svg>;
export const Badge = ({ icon, bg = C.yellow, color = C.ink, size = 88, alone }: { icon: IconName; bg?: string; color?: string; size?: number; alone?: boolean }) => (
  <View style={{ alignSelf: useSide(alone), width: size, height: size, borderRadius: size > 60 ? 26 : 14, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={size * 0.5} color={color} /></View>
);

/* ---------- controls ---------- */
type BtnKind = "primary" | "yellow" | "outline" | "ghost" | "danger" | "outlineDark";
const BTN: Record<BtnKind, { bg: string; fg: string; line?: string }> = {
  primary: { bg: C.plum, fg: "#FFFFFF" }, yellow: { bg: C.yellow, fg: C.ink }, outline: { bg: "transparent", fg: C.plum, line: C.plum }, ghost: { bg: "transparent", fg: C.plum }, danger: { bg: "transparent", fg: C.red, line: C.red }, outlineDark: { bg: "transparent", fg: "#FFFFFF", line: "#B79DB4" },
};
export function Btn({ label, onPress, kind = "primary", icon, disabled, flex, small, style }: { label: string; onPress: () => unknown; kind?: BtnKind; icon?: IconName; disabled?: boolean; flex?: number; small?: boolean; style?: StyleProp<ViewStyle> }) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const lock = useRef(false);
  const { fail } = useApp();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const k = BTN[kind];
  const run = async () => {
    if (lock.current) return;
    lock.current = true;
    try {
      const r = onPress();
      if (r instanceof Promise) { setBusy(true); await r; }
    } catch (e) {
      fail(e);
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy }} disabled={disabled || busy} onPress={run}
      style={({ pressed }) => [{ minHeight: 52, borderRadius: 14, paddingHorizontal: small ? 8 : 14, paddingVertical: 6, backgroundColor: k.bg, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, k.line ? { borderWidth: 1.5, borderColor: k.line } : null, flex ? { flex } : null, style]}>
      {busy ? <ActivityIndicator color={k.fg} /> : <Row gap={8} style={{ justifyContent: "center" }}>{icon ? <Icon name={icon} size={20} color={k.fg} /> : null}<T s={small ? 15 : 16} w={700} c={k.fg} center lh={1.3} style={{ flexShrink: 1 }}>{label}</T></Row>}
    </Pressable>
  );
}
export const IconBtn = ({ name, label, onPress, bg = "#FFFFFF", color = C.ink, fill, disabled, size = 44 }: { name: IconName; label: string; onPress: () => void; bg?: string; color?: string; fill?: string; disabled?: boolean; size?: number }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={4} style={({ pressed }) => ({ width: size, height: size, borderRadius: 14, backgroundColor: bg, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}><Icon name={name} color={color} fill={fill} /></Pressable>
);
export function useBack(fallback = "/home") {
  const r = useRouter();
  return useCallback(() => (r.canGoBack() ? r.back() : r.replace(fallback as "/home")), [r, fallback]);
}
export function Header({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  const { t } = useApp();
  const back = useBack();
  return <Row style={{ minHeight: 44 }}><IconBtn name="back" label={t.back} onPress={onBack ?? back} />{title ? <T s={21} w={700} flex heading lines={2}>{title}</T> : <View style={{ flex: 1 }} />}{right}</Row>;
}
export const Chip = ({ label, on, onPress, bg = "#FFFFFF" }: { label: string; on: boolean; onPress: () => void; bg?: string }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: "center", backgroundColor: on ? C.plum : bg }}><T s={14} w={600} c={on ? "#FFFFFF" : C.ink}>{label}</T></Pressable>
);
export const Chips = ({ children }: { children: ReactNode }) => <Row gap={8} wrap>{children}</Row>;
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  const { rtl } = useApp();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={() => onChange(!on)} hitSlop={8} style={{ width: 52, height: 30, borderRadius: 15, padding: 3, backgroundColor: on ? C.plum : C.switchOff, alignItems: on !== rtl ? "flex-end" : "flex-start" }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: "#FFFFFF" }} />
    </Pressable>
  );
}
export function ToggleRow({ title, sub, on, onChange }: { title: string; sub?: string; on: boolean; onChange: (v: boolean) => void }) {
  return <Row><Col flex gap={1}><T w={600} s={16}>{title}</T>{sub ? <T s={14} c={C.muted}>{sub}</T> : null}</Col><Toggle on={on} onChange={onChange} label={title} /></Row>;
}
export function Field({ label, style, multiline, ltrText, ...p }: TextInputProps & { label?: string; ltrText?: boolean }) {
  const [focus, setFocus] = useState(false);
  const d = useDir();
  return (
    <Col gap={6} style={style as ViewStyle}>
      {label ? <T s={14} w={600}>{label}</T> : null}
      <TextInput {...p} multiline={multiline} accessibilityLabel={p.accessibilityLabel ?? label} placeholderTextColor="#75657F" maxFontSizeMultiplier={1.4} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[{ minHeight: multiline ? 80 : 52, borderRadius: 14, borderWidth: focus ? 2 : 1.5, borderColor: focus ? C.plum : C.border, backgroundColor: "#FFFFFF", paddingHorizontal: 14, paddingVertical: 10, fontFamily: font(400), fontSize: 16, color: C.ink, textAlignVertical: multiline ? "top" : "center" }, d.text, ltrText && { writingDirection: "ltr" }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
    </Col>
  );
}
export function Stepper({ value, onMinus, onPlus, minusLabel, plusLabel, bg = C.lilac, minusOff, plusOff, big }: { value: string; onMinus: () => void; onPlus: () => void; minusLabel: string; plusLabel: string; bg?: string; minusOff?: boolean; plusOff?: boolean; big?: boolean }) {
  return <Row gap={8}><IconBtn name="minus" label={minusLabel} onPress={onMinus} bg={bg} color={C.plum} disabled={minusOff} />{value ? <View style={{ minWidth: big ? 64 : 34 }}><T s={big ? 24 : 20} w={700} center>{value}</T></View> : null}<IconBtn name="plus" label={plusLabel} onPress={onPlus} bg={bg} color={C.plum} disabled={plusOff} /></Row>;
}
export const Pick = ({ title, sub, on, onPress, left }: { title: string; sub?: string; on: boolean; onPress: () => void; left?: ReactNode }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress} style={{ minHeight: 54, borderRadius: 16, padding: 14, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: on ? C.plum : "transparent" }}>
    <Row>{left}<Col flex gap={1}><T s={16} w={on || sub ? 600 : 400}>{title}</T>{sub ? <T s={14} c={C.muted}>{sub}</T> : null}</Col><View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 7 : 2, borderColor: on ? C.plum : C.border }} /></Row>
  </Pressable>
);
export const NavRow = ({ icon, title, sub, onPress, chevron = true }: { icon: IconName; title: string; sub?: string; onPress?: () => void; chevron?: boolean }) => (
  <Pressable accessibilityRole="button" disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ minHeight: 52, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
    <Row gap={14}><Icon name={icon} /><Col flex gap={1}><T s={16} w={sub ? 600 : 400}>{title}</T>{sub ? <T s={14} c={C.muted} lines={2}>{sub}</T> : null}</Col>{chevron && onPress ? <Icon name="chevron" size={18} color={C.muted} /> : null}</Row>
  </Pressable>
);
export const Tag = ({ label, color = C.green, bg }: { label: string; color?: string; bg?: string }) => <View style={{ borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: bg ?? color }}><T s={13} w={700} c={bg ? color : "#FFFFFF"}>{label}</T></View>;
export const Info = ({ icon, title, sub, color = C.ink }: { icon: IconName; title: string; sub?: string; color?: string }) => <Row align="flex-start"><Icon name={icon} color={color === C.ink ? C.plum : color} /><Col flex gap={1}><T w={600} c={color}>{title}</T>{sub ? <T s={14} c={C.muted}>{sub}</T> : null}</Col></Row>;
export const KeyVal = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => <Row style={{ justifyContent: "space-between" }}><T c={strong ? C.ink : C.muted} w={strong ? 600 : 400} flex>{k}</T><T s={strong ? 18 : 15} w={strong ? 700 : 600}>{v}</T></Row>;

/* ---------- the price steps, the picture the whole app is built around ---------- */
export function Steps({ steps, h = [130, 55], dark, nowLabel, under }: { steps: StepView[]; h?: [number, number]; dark?: boolean; nowLabel?: string; under?: (string | null)[] }) {
  const n = Math.max(1, steps.length - 1);
  const small = steps.length > 5;
  return (
    <Row gap={6} align="flex-end">
      {steps.map((p, i) => {
        const now = p.state === "now", past = p.state === "past";
        const bg = now ? C.yellow : dark ? (past ? C.plumDark : C.plum) : past ? C.lilac : "#FFFFFF";
        const fg = now ? C.ink : dark ? (past ? "#C9B3C6" : "#FFFFFF") : past ? C.muted : C.ink;
        return (
          <View key={i} accessible accessibilityLabel={`${p.price / 100}, ${p.label}`} style={{ flex: 1, gap: 6 }}>
            <View style={{ height: h[0] - ((h[0] - h[1]) * i) / n, paddingTop: 10, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, backgroundColor: bg, borderWidth: !dark && p.state === "next" ? 1.5 : 0, borderColor: C.line }}>
              <T s={now ? (small ? 18 : 24) : small ? 14 : 18} w={now ? 800 : 600} c={fg} strike={past} center lh={1.2}>{String(p.price / 100)}</T>
            </View>
            <T s={13} w={now ? 700 : 500} c={dark ? (now ? "#FFFFFF" : C.onDarkMuted) : now ? C.ink : C.muted} center lines={1}>{now && nowLabel ? nowLabel : p.label}</T>
            {under ? <T s={13} w={600} center lines={1}>{under[i] ?? "–"}</T> : null}
          </View>
        );
      })}
    </Row>
  );
}
export function MiniSteps({ steps }: { steps: StepView[] }) {
  const n = Math.max(1, steps.length - 1);
  return <Row gap={3} align="flex-end">{steps.map((p, i) => <View key={i} style={{ width: 9, height: 26 - (16 * i) / n, borderRadius: 3, backgroundColor: p.state === "now" ? C.yellow : C.lilacBar }} />)}</Row>;
}
export function OfferRow({ o }: { o: OfferCard }) {
  const { t, money } = useApp();
  const r = useRouter();
  const off = o.state !== "live";
  const tag = { live: "", sold_out: t.soldOutTag, ended: t.endedTag, paused: t.pausedTag, scheduled: t.soonTag }[o.state];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${o.title}, ${o.shop.name}, ${money(o.price)}, ${off ? tag : t.left(o.left)}`} onPress={() => r.push({ pathname: "/offer/[id]", params: { id: o.id } })} style={({ pressed }) => ({ backgroundColor: "#FFFFFF", borderRadius: 18, padding: 12, opacity: pressed ? 0.8 : off ? 0.65 : 1 })}>
      <Row gap={14}>
        <FoodTile icon={o.icon} size={96} />
        <Col flex gap={1}>
          <T s={16} w={600} lines={1}>{o.title}</T>
          <T s={13} c={C.muted} lines={1}>{[o.shop.name, o.distanceLabel].filter(Boolean).join(" · ")}</T>
          <Row gap={6} align="flex-end" style={{ justifyContent: "space-between" }}>
            <Col flex><Row gap={8} align="baseline" wrap><T s={22} w={700}>{money(o.price)}</T>{o.usualPrice > o.price ? <T s={13} c={C.muted} strike>{money(o.usualPrice)}</T> : null}</Row><T s={13} w={600} c={C.plum} lines={1}>{off ? tag : o.next ? t.at(money(o.next.price), o.next.label) : t.lowest}</T></Col>
            <Col gap={2} style={{ alignItems: "center" }}><MiniSteps steps={o.steps} /><T s={13} w={600} c={C.muted}>{off ? "" : t.left(o.left)}</T></Col>
          </Row>
        </Col>
      </Row>
    </Pressable>
  );
}

/* ---------- pages ---------- */
type ScreenProps = { children: ReactNode; footer?: ReactNode; bg?: string; scroll?: boolean; pad?: number; gap?: number; refresh?: () => Promise<unknown>; tabs?: boolean; top?: ReactNode; fill?: boolean };
export function Screen({ children, footer, bg = C.bg, scroll = true, pad = 20, gap = 16, refresh, tabs, top, fill }: ScreenProps) {
  const [pulling, setPulling] = useState(false);
  const pull = refresh ? <RefreshControl refreshing={pulling} tintColor={C.plum} colors={[C.plum]} onRefresh={async () => { setPulling(true); await refresh().catch(() => null); setPulling(false); }} /> : undefined;
  const inner = { padding: pad, paddingTop: 12, gap, maxWidth: 560, width: "100%", alignSelf: "center" } as ViewStyle;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={tabs ? ["top"] : ["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        {top}
        {scroll ? <ScrollView keyboardShouldPersistTaps="handled" refreshControl={pull} contentContainerStyle={[inner, fill && { flexGrow: 1 }]}>{children}</ScrollView> : <View style={[inner, { flex: 1 }]}>{children}</View>}
        {footer ? <View style={{ paddingHorizontal: 20, paddingVertical: 14, gap: 10, maxWidth: 560, width: "100%", alignSelf: "center" }}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export const Loading = () => <View style={{ flex: 1, minHeight: 240, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="large" color={C.plum} /></View>;
export function Empty({ icon = "bag", title, text, children }: { icon?: IconName; title: string; text?: string; children?: ReactNode }) {
  return <View style={{ alignItems: "center", gap: 12, paddingVertical: 48 }}><Badge icon={icon} bg={C.lilac} color={C.plum} /><T s={19} w={700} center>{title}</T>{text ? <T c={C.muted} center style={{ maxWidth: 300 }}>{text}</T> : null}{children}</View>;
}
export function Sheet({ open, onClose, title, text, children }: { open: boolean; onClose: () => void; title: string; text?: string; children: ReactNode }) {
  const { t } = useApp();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityLabel={t.close} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(46,15,43,0.55)" }]} />
        <SafeAreaView edges={["bottom"]} style={{ backgroundColor: C.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "88%" }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, maxWidth: 560, width: "100%", alignSelf: "center" }}>
            <Row><T s={19} w={700} flex heading>{title}</T><IconBtn name="x" label={t.close} onPress={onClose} /></Row>
            {text ? <T c={C.muted}>{text}</T> : null}
            {children}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Toast() {
  const { toastMsg } = useApp();
  if (!toastMsg) return null;
  return <SafeAreaView pointerEvents="none" style={[StyleSheet.absoluteFill, { justifyContent: "flex-start" }]}><View accessibilityLiveRegion="polite" style={{ margin: 16, borderRadius: 14, padding: 14, backgroundColor: C.ink, alignSelf: "center", maxWidth: 520 }}><T w={600} c="#FFFFFF" center>{toastMsg}</T></View></SafeAreaView>;
}

/* ---------- data ---------- */
const memory = new Map<string, unknown>();
export const forgetAll = () => memory.clear();
/** Loads a page from the server, shows the last copy while it refreshes, and loads again whenever the page comes back into view. */
export function useData<R>(path: string | null, everySec = 0) {
  const { lang, me } = useApp();
  const key = `${me?.id}|${lang}|${path}`;
  const [state, set] = useState<{ key: string; data?: R; error?: ApiFail; at: number }>({ key, data: memory.get(key) as R | undefined, at: Date.now() });
  const latest = useRef(key);
  latest.current = key;
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api.get<R>(path);
      memory.set(key, data);
      if (latest.current === key) set({ key, data, at: Date.now() });
    } catch (e) {
      const error = e instanceof ApiFail ? e : new ApiFail(0, "app", String(e));
      if (latest.current === key) set({ key, data: memory.get(key) as R | undefined, error, at: Date.now() });
    }
  }, [key, path]);
  useFocusEffect(useCallback(() => {
    void reload();
    if (!everySec) return;
    const i = setInterval(() => void reload(), everySec * 1000);
    return () => clearInterval(i);
  }, [reload, everySec]));
  const mine = state.key === key;
  const setData = useCallback((data: R) => { memory.set(key, data); set({ key, data, at: Date.now() }); }, [key]);
  return { data: mine ? state.data : (memory.get(key) as R | undefined), error: mine ? state.error : undefined, at: state.at, reload, setData };
}
/** Counts down from what the server said, so a wrong clock on the phone does not matter. */
export function useCountdown(seconds: number | null | undefined, at: number, onEnd?: () => void) {
  const [now, tick] = useState(Date.now());
  const end = useRef(onEnd);
  end.current = onEnd;
  const fired = useRef(0);
  useEffect(() => {
    if (seconds === null || seconds === undefined) return;
    const i = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(i);
  }, [seconds, at]);
  const left = seconds === null || seconds === undefined ? null : Math.max(0, Math.ceil(seconds - (Math.max(now, at) - at) / 1000));
  useEffect(() => {
    if (left === 0 && seconds && fired.current !== at) { fired.current = at; end.current?.(); }
  }, [left, at, seconds]);
  return left;
}
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export function Guard<R>({ q, children }: { q: { data?: R; error?: ApiFail; reload: () => Promise<void> }; children: (d: R) => ReactNode }) {
  const { t } = useApp();
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Empty icon="refresh" title={q.error.message}><Btn label={t.retry} onPress={q.reload} style={{ minWidth: 200 }} /></Empty>;
  return <Loading />;
}
