import { useApp } from "../src/app-state";
import { Card, Header, Screen, T } from "../src/ui";

export default function Terms() {
  const { t, config } = useApp();
  return <Screen><Header title={t.terms} /><Card><T>{config?.terms || "—"}</T></Card><T s={19} w={700} heading>{t.privacy}</T><Card><T>{config?.privacy || "—"}</T></Card></Screen>;
}
