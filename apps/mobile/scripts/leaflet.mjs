// Puts the map library inside the app, so the map page never loads code from a third party.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const dir = createRequire(import.meta.url).resolve("leaflet/package.json").replace("package.json", "dist/");
const js = readFileSync(dir + "leaflet.js", "utf8").replace(/\n\/\/# sourceMappingURL.*/, "").replaceAll("</script", "<\\/script");
const css = readFileSync(dir + "leaflet.css", "utf8");
writeFileSync(new URL("../src/leaflet.ts", import.meta.url), `// Made by scripts/leaflet.mjs. Do not edit.\nexport const LEAFLET_JS = ${JSON.stringify(js)};\nexport const LEAFLET_CSS = ${JSON.stringify(css)};\n`);
