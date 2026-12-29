import { useApp } from "../../../src/app-state";
import { TabBar, Tabs } from "../../../src/TabBar";
import type { IconName } from "../../../src/ui";

export default function ShopTabs() {
  const { t, me } = useApp();
  const orders: [IconName, string] = ["bag", t.tabOrders];
  const items: Record<string, [IconName, string]> = me?.shop?.isOwner ? { index: ["home", t.tabToday], orders, earnings: ["wallet", t.tabEarnings], me: ["shop", t.tabShop] } : { orders, me: ["shop", t.tabShop] };
  return <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} items={items} />}><Tabs.Screen name="index" /><Tabs.Screen name="orders" /><Tabs.Screen name="earnings" /><Tabs.Screen name="me" /></Tabs>;
}
