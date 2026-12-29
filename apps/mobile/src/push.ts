import * as Notifications from "expo-notifications";
import { AppState, Linking, Platform } from "react-native";
import { api } from "./api";
import type { Dict } from "./i18n";

/**
 * Push messages on the phone. The server decides who gets what and when.
 * This file only asks for permission, tells the server where this phone can be reached, and opens the right page when a message is tapped.
 */
export type Permission = "on" | "ask" | "blocked";

// A message that comes while the app is open is shown as well.
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }) });

/** Android shows these names in its own settings, where each can be turned off. The ids match the ones the server sends. */
export async function pushChannels(t: Dict) {
  if (Platform.OS !== "android") return;
  const { AndroidImportance: I } = Notifications;
  const look = { vibrationPattern: [0, 250, 150, 250], lightColor: "#FFC72C" };
  await Promise.all([
    Notifications.setNotificationChannelAsync("deals", { name: t.chDeals, importance: I.HIGH, ...look }),
    Notifications.setNotificationChannelAsync("orders", { name: t.chOrders, importance: I.HIGH, ...look }),
    Notifications.setNotificationChannelAsync("news", { name: t.chNews, importance: I.DEFAULT }),
  ]).catch(() => null);
}

export async function pushState(): Promise<Permission> {
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  return p?.granted ? "on" : p?.canAskAgain ? "ask" : "blocked";
}

let known = "";
async function tell(token: string) {
  const to = `${token}|${api.base()}`;
  if (known === to) return;
  await api.put("/me/device", { platform: Platform.OS, token });
  known = to;
}
/** Gives the server this phone's address, if the person allows messages. Safe to call often. */
export async function registerPhone() {
  if (api.isDemo() || !api.signedIn() || (await pushState()) !== "on") return;
  try { await tell((await Notifications.getDevicePushTokenAsync()).data as string); } catch (e) { console.warn("push", (e as Error).message); }
}
/** After signing out, the next person has to be registered again. */
export const forgetPhone = () => { known = ""; void Notifications.dismissAllNotificationsAsync().catch(() => null); void Notifications.setBadgeCountAsync(0).catch(() => null); };

/** Asks the phone for permission. If it was refused before, only the phone's settings can change it. */
export async function askPush(openSettings = false): Promise<Permission> {
  const now = await pushState();
  if (now === "blocked" && openSettings) await Linking.openSettings();
  if (now !== "ask") return now;
  await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } }).catch(() => null);
  const next = await pushState();
  if (next === "on") void registerPhone();
  return next;
}

/** Keeps the address fresh: it can change, and permission can be given in the phone's settings while the app waits. */
export function watchPhone(onBack: () => void) {
  const a = Notifications.addPushTokenListener((x) => { if (!api.isDemo() && api.signedIn()) void tell(x.data as string).catch(() => null); });
  const b = AppState.addEventListener("change", (s) => { if (s === "active") { void registerPhone(); void Notifications.setBadgeCountAsync(0).catch(() => null); onBack(); } });
  return () => { a.remove(); b.remove(); };
}

const PAGES = /^\/(home|orders|notifications|offer\/[\w-]+|order\/[\w-]+(\/rate)?|shop(\/orders|\/new)?)$/;
/** The page behind the message that was tapped, also when the tap started the app. */
export function useTapped(): { link: string; done: () => void } | null {
  const r = Notifications.useLastNotificationResponse();
  if (!r) return null;
  const link = r.notification.request.content.data?.link;
  return { link: typeof link === "string" && PAGES.test(link) ? link : "/notifications", done: () => { try { Notifications.clearLastNotificationResponse(); } catch { /* already cleared */ } } };
}

/** Preview mode has no server, so the phone sends itself a message to show how they look. */
export async function sampleNotice(m: { title: string; body: string; link: string }, inSec: number, channelId = "deals") {
  if ((await pushState()) !== "on") return;
  await Notifications.scheduleNotificationAsync({ content: { title: m.title, body: m.body, data: { link: m.link }, sound: true }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: inSec, channelId } }).catch(() => null);
}
