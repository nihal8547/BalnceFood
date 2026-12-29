import { useState } from "react";
import { api } from "../src/api";
import { useApp } from "../src/app-state";
import { Btn, Field, Header, Screen, useBack } from "../src/ui";

export default function Server() {
  const { t, setServer, toast } = useApp();
  const [url, setUrl] = useState(api.base());
  const back = useBack("/welcome");
  return (
    <Screen><Header title={t.server} />
      <Field ltrText label={t.serverText} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://" />
      <Btn label={t.serverSave} disabled={!/^https?:\/\/.+/.test(url.trim())} onPress={async () => { const ok = await setServer(url.trim()); toast(ok ? t.serverOk : t.noServer); if (ok) back(); }} />
    </Screen>
  );
}
