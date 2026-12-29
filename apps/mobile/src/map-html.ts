import { colors } from "@daraj/shared";
import { LEAFLET_CSS, LEAFLET_JS } from "./leaflet";

export type Pin = { id: string; label: string; lat: number; lng: number; on: boolean };
export type MapState = { pins: Pin[]; me: { lat: number; lng: number } | null };
/** A small page that only draws tiles and price pins. Taps are sent back to the app. */
export const mapHtml = (tiles: string, credit: string) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta name="referrer" content="origin"><style>${LEAFLET_CSS}
html,body,#m{height:100%;margin:0;background:${colors.lilac}}.p{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;font:700 15px Rubik,sans-serif;padding:8px 12px;border-radius:16px 16px 16px 4px;border:2px solid #fff;background:${colors.plum};color:#fff}.p.on{background:${colors.yellow};color:${colors.ink};font-size:17px}.me{width:16px;height:16px;border-radius:50%;background:#1a73c9;border:3px solid #fff;box-shadow:0 0 0 1px #1a73c955}</style></head><body><div id="m"></div><script>${LEAFLET_JS}</script><script>
var send=function(o){var s=JSON.stringify(o);window.ReactNativeWebView?ReactNativeWebView.postMessage(s):parent.postMessage(s,"*")};
var map=L.map("m",{zoomControl:false}).setView([24.7,46.68],13);map.attributionControl.setPrefix("");map.attributionControl.setPosition("topright");
L.tileLayer(${JSON.stringify(tiles)},{maxZoom:19,attribution:${JSON.stringify(credit)}}).addTo(map);
var layer=L.layerGroup().addTo(map),first=true;
window.draw=function(s){layer.clearLayers();var pts=[];if(s.me){L.marker([s.me.lat,s.me.lng],{icon:L.divIcon({className:"",html:'<div class="me"></div>',iconSize:[22,22]}),interactive:false}).addTo(layer);pts.push([s.me.lat,s.me.lng])}
s.pins.forEach(function(p){var d=document.createElement("div");d.className="p"+(p.on?" on":"");d.dir="auto";d.textContent=p.label;L.marker([p.lat,p.lng],{icon:L.divIcon({className:"",html:d,iconSize:[0,0]}),zIndexOffset:p.on?1000:0}).on("click",function(){send({pin:p.id})}).addTo(layer);pts.push([p.lat,p.lng])});
if(first&&pts.length){first=false;map.fitBounds(pts,{paddingTopLeft:[60,110],paddingBottomRight:[60,60],maxZoom:15})}};
window.go=function(a,b){map.flyTo([a,b],15)};
window.addEventListener("message",function(e){try{var o=JSON.parse(e.data);if(o.draw)draw(o.draw);if(o.go)go(o.go.lat,o.go.lng)}catch(_){}});
send({ready:true});</script></body></html>`;
