import { useRouter } from "expo-router";
import { useApp } from "../src/app-state";
import { callPhone, openWhatsapp } from "../src/device";
import { C, Card, Header, ltr, NavRow, Screen, T } from "../src/ui";

export default function Help() {
  const { t, config } = useApp();
  const r = useRouter();
  const { supportPhone: p, supportWhatsapp: w } = config ?? { supportPhone: "", supportWhatsapp: "" };
  return <Screen><Header title={t.helpComplaints} /><T c={C.muted}>{t.helpText}</T><Card gap={2}><NavRow icon="bag" title={t.myOrders} onPress={() => r.push("/orders")} />{w ? <NavRow icon="send" title={t.whatsapp} sub={ltr(w)} onPress={() => openWhatsapp(w)} /> : null}{p ? <NavRow icon="phone" title={t.callUs} sub={ltr(p)} onPress={() => callPhone(p)} /> : null}<NavRow icon="doc" title={t.terms} onPress={() => r.push("/terms")} /></Card>{!p && !w ? <T c={C.muted}>{t.noSupport}</T> : null}</Screen>;
}
