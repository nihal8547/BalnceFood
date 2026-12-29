import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Linking, Platform } from "react-native";

export async function whereAmI(): Promise<{ lat: number; lng: number } | null> {
  const p = await Location.requestForegroundPermissionsAsync();
  if (!p.granted) return null;
  const l = (await Location.getLastKnownPositionAsync({ maxAge: 300_000 }).catch(() => null)) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  return l ? { lat: l.coords.latitude, lng: l.coords.longitude } : null;
}
export async function pickPhoto() {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
  const a = r.canceled ? null : r.assets[0];
  return a ? { uri: a.uri, mimeType: a.mimeType, file: a.file as Blob | undefined } : null;
}
const open = (u: string) => void Linking.openURL(u).catch(() => null);
export const callPhone = (n: string) => open(`tel:${n}`);
export const openWhatsapp = (n: string) => open(`https://wa.me/${n.replace(/\D/g, "")}`);
export const directions = (s: { lat: number; lng: number }) => open(Platform.OS === "ios" ? `http://maps.apple.com/?daddr=${s.lat},${s.lng}` : `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`);
