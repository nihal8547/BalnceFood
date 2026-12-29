import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import { api } from "./api";
import { mapHtml, type MapState } from "./map-html";

export type MapHandle = { go(lat: number, lng: number): void };
type Props = { state: MapState; tiles: string; credit: string; onPin: (id: string) => void };
export const MapFrame = forwardRef<MapHandle, Props>(function MapFrame({ state, tiles, credit, onPin }, ref) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => mapHtml(tiles, credit), [tiles, credit]);
  // The phone may close the page behind the map to save memory. Open it again, but not for ever.
  const [life, setLife] = useState(0);
  const again = () => { setReady(false); setLife((n) => Math.min(n + 1, 5)); };
  const run = (js: string) => web.current?.injectJavaScript(`${js};true;`);
  useImperativeHandle(ref, () => ({ go: (a, b) => run(`go(${Number(a)},${Number(b)})`) }));
  // JSON is valid JavaScript once the two odd line separators are escaped.
  useEffect(() => { if (ready) run(`draw(${JSON.stringify(state).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")})`); }, [ready, state]);
  return (
    <WebView<object> key={life} ref={web} onRenderProcessGone={again} onContentProcessDidTerminate={again} source={{ html, baseUrl: api.base() || "https://localhost" }} originWhitelist={["*"]} style={{ flex: 1, backgroundColor: "#E9DFEA" }} onShouldStartLoadWithRequest={(r) => !r.isTopFrame || r.url.startsWith("about:") || r.url.startsWith(api.base() || "https://localhost")}
      onMessage={(e) => { const m = JSON.parse(e.nativeEvent.data) as { ready?: true; pin?: string }; if (m.ready) setReady(true); if (m.pin) onPin(m.pin); }} />
  );
});
