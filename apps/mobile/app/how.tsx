import { useRouter } from "expo-router";
import { View } from "react-native";
import { useApp } from "../src/app-state";
import { Btn, C, Col, Header, Icon, Row, Screen, T, type IconName } from "../src/ui";

export default function How() {
  const { t, appName } = useApp();
  const r = useRouter();
  const icons: (IconName | null)[] = [null, "clock", "lock", "shop"];
  return (
    <Screen gap={22} footer={<Btn label={t.gotIt} onPress={() => r.push("/login")} />}>
      <Header title={t.howTitle(appName)} />
      {t.how.map(([a, b], i) => (
        <Row key={a} gap={16}>
          <View style={{ width: 92, height: 92, borderRadius: 18, backgroundColor: C.lilac, alignItems: "center", justifyContent: "center" }}>
            {icons[i] ? <Icon name={icons[i]!} size={38} /> : <Row gap={4} align="flex-end">{[56, 44, 33, 21].map((h, k) => <View key={h} style={{ width: 13, height: h, borderRadius: 3, backgroundColor: k === 2 ? C.yellow : C.lilacBar }} />)}</Row>}
          </View>
          <Col flex gap={4}><T s={17} w={700}>{a}</T><T c={C.muted}>{b}</T></Col>
        </Row>
      ))}
    </Screen>
  );
}
