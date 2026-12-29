import type { ComponentProps } from "react";
import { Tabs } from "expo-router/js-tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, Icon, Row, T, type IconName } from "./ui";

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];
export function TabBar({ state, emitter, navigateToTab, items }: BarProps & { items: Record<string, [IconName, string]> }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: "#FFFFFF", borderTopWidth: 1, borderColor: C.line, paddingBottom: bottom }}>
      <Row gap={0} style={{ maxWidth: 560, width: "100%", alignSelf: "center" }}>
        {state.routes.filter((r) => items[r.name]).map((r) => {
          const on = state.routes[state.index]?.key === r.key;
          const [icon, label] = items[r.name]!;
          return <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => { const e = emitter.emit({ type: "tabPress", target: r.key, canPreventDefault: true }); if (!on && !e.defaultPrevented) navigateToTab(r.key); }} style={{ flex: 1, minHeight: 60, alignItems: "center", justifyContent: "center", gap: 3 }}><Icon name={icon} color={on ? C.plum : C.muted} fill={on ? C.yellow : undefined} /><T s={12} w={on ? 700 : 500} c={on ? C.plum : C.muted} center lines={1}>{label}</T></Pressable>;
        })}
      </Row>
    </View>
  );
}
export { Tabs };
