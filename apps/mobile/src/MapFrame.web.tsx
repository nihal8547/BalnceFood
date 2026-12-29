import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { MapHandle } from "./MapFrame";
import { mapHtml, type MapState } from "./map-html";

export const MapFrame = forwardRef<MapHandle, { state: MapState; tiles: string; credit: string; onPin: (id: string) => void }>(function MapFrame({ state, tiles, credit, onPin }, ref) {
  const f = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => mapHtml(tiles, credit), [tiles, credit]);
  const tell = (o: object) => f.current?.contentWindow?.postMessage(JSON.stringify(o), "*");
  useImperativeHandle(ref, () => ({ go: (lat, lng) => tell({ go: { lat, lng } }) }));
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== f.current?.contentWindow || typeof e.data !== "string") return;
      const m = JSON.parse(e.data) as { ready?: true; pin?: string };
      if (m.ready) setReady(true);
      if (m.pin) onPin(m.pin);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onPin]);
  useEffect(() => { if (ready) tell({ draw: state }); }, [ready, state]);
  return <iframe ref={f} title="Map" srcDoc={html} style={{ flex: 1, border: 0, width: "100%", height: "100%" }} />;
});
