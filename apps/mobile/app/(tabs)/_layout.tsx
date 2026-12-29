import { useApp } from "../../src/app-state";
import { TabBar, Tabs } from "../../src/TabBar";

export default function CustomerTabs() {
  const { t } = useApp();
  return <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} items={{ home: ["home", t.tabHome], map: ["map", t.tabMap], orders: ["bag", t.tabOrders], profile: ["user", t.tabProfile] }} />}><Tabs.Screen name="home" /><Tabs.Screen name="map" /><Tabs.Screen name="orders" /><Tabs.Screen name="profile" /></Tabs>;
}
