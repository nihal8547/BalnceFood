// Records real answers from a freshly seeded API, so the app can be tried without a server.
// Run: API_URL=http://localhost:4000 node scripts/record-demo.mjs   (the API needs DEMO_MODE=true)
import { writeFileSync } from "node:fs";
const API = process.env.API_URL ?? "http://localhost:4000";
const LANGS = ["en", "ar"];
const raw = async (method, path, token, lang, body) => {
  const r = await fetch(API + path, { method, headers: { "accept-language": lang, ...(token && { authorization: `Bearer ${token}` }), ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(data)}`);
  return data;
};
const signIn = async (phone) => { await raw("POST", "/auth/otp", null, "en", { phone }); return (await raw("POST", "/auth/verify", null, "en", { phone, code: "123456" })).tokens.accessToken; };

async function person(phone) {
  const token = await signIn(phone);
  const pages = {}; // path -> { en, ar }
  const acts = {}; // name -> { answer, then: pages that changed }
  const both = async (path) => Object.fromEntries(await Promise.all(LANGS.map(async (l) => [l, await raw("GET", path, token, l)])));
  const get = async (...paths) => { for (const p of paths) pages[p] = await both(p); };
  const act = async (name, method, path, body, look, pick) => {
    const answer = await raw(method, path, token, "en", body);
    const seen = {};
    for (const p of typeof look === "function" ? look(answer) : look) seen[p] = await both(p);
    acts[name] = { answer: pick ? { from: pick(answer) } : answer, then: seen };
    return answer;
  };
  return { token, pages, acts, get, act };
}

const c = await person("+97455123456");
await c.get("/config", "/me", "/home", "/notifications", "/orders", "/saved-shops", "/areas?q=", "/offers?radiusM=10000", "/offers?sort=near", "/offers?sort=price", "/offers?sort=drop");
for (const f of ["veg=true", "veg=false", ...["bakery", "meals", "snacks", "cake"].map((x) => `categories=${x}`)]) await c.get(`/offers?${f}`);
for (const f of ["veg=true", "veg=false", ...["bakery", "meals", "snacks", "cake"].map((x) => `categories=${x}`), ...["wheat", "milk", "eggs", "nuts"].map((x) => `avoid=${x}`), "maxPrice=3000", "minPrice=3000&maxPrice=5000", "minPrice=5000"]) await c.get(`/offers?sort=near&${f}`);
const offers = c.pages["/offers?radiusM=10000"].en;
for (const o of offers) await c.get(`/offers/${o.id}`, `/offers/${o.id}/similar`, `/shops/${o.shop.id}`);
for (const s of c.pages["/saved-shops"].en) if (!c.pages[`/shops/${s.id}`]) await c.get(`/shops/${s.id}`);
for (const o of c.pages["/orders"].en.past) await c.get(`/orders/${o.id}`);
const bought = [];
for (const o of offers.filter((x) => x.state === "live")) {
  const order = await c.act(`hold ${o.id}`, "POST", "/orders", { offerId: o.id, qty: 1 }, (a) => [`/orders/${a.id}`], (a) => `/orders/${a.id}`);
  const p = `/orders/${order.id}`;
  for (const qty of [2, 1]) await c.act(`qty${qty} ${order.id}`, "PATCH", p, { qty }, [p], () => p);
  await c.act(`pay ${order.id}`, "POST", `${p}/pay`, { method: "naps" }, [p], () => p);
  bought.push(p);
}
const failed = {};
for (const l of LANGS) {
  const order = await raw("POST", "/orders", c.token, l, { offerId: offers[0].id, qty: 1 });
  const r = await fetch(`${API}/orders/${order.id}/pay`, { method: "POST", headers: { "accept-language": l, authorization: `Bearer ${c.token}`, "content-type": "application/json" }, body: JSON.stringify({ method: "naps", simulateFailure: true }) });
  failed[l] = (await r.json()).message;
  await raw("POST", `/orders/${order.id}/cancel`, c.token, l, {});
}

const s = await person("+97450000001");
await s.get("/me", "/my-shop", "/my-shop/today", "/my-shop/items", "/my-shop/times", "/my-shop/orders", "/my-shop/earnings", "/my-shop/statement");
const mine = s.pages["/my-shop/today"].en.offers[0].id;
const page = `/my-shop/offers/${mine}`;
await s.get(page, "/areas?q=");
const wrong = Object.fromEntries(await Promise.all(LANGS.map(async (l) => [l, (await (await fetch(`${API}/my-shop/check`, { method: "POST", headers: { "accept-language": l, authorization: `Bearer ${s.token}`, "content-type": "application/json" }, body: JSON.stringify({ code: "0000" }) })).json()).message])));
const taken = s.pages["/my-shop/orders"].en.waiting[0].id;
for (const p of bought) if (!p.includes(taken)) await c.act(`got ${p.split("/")[2]}`, "POST", `${p}/collected`, {}, [p], () => p);
for (const o of s.pages["/my-shop/orders"].en.waiting) await s.act(`hand ${o.id}`, "POST", `/my-shop/orders/${o.id}/hand-over`, {}, ["/my-shop/orders", "/my-shop/today"]);
// The shop handed this one over, so only its new state is read.
const late = `/orders/${taken}`;
c.acts[`got ${taken}`] = { answer: { from: late }, then: { [late]: Object.fromEntries(await Promise.all(LANGS.map(async (l) => [l, await raw("GET", late, c.token, l)]))) } };
await s.act("hold", "PATCH", page, { hold: true }, [page], () => page);
await s.act("release", "PATCH", page, { hold: false }, [page], () => page);
await s.act("less", "PATCH", page, { stock: -1 }, [page, "/my-shop/today"], () => page);
await s.act("more", "PATCH", page, { stock: 1 }, [page, "/my-shop/today"], () => page);
await s.act("end", "PATCH", page, { end: true }, [page, "/my-shop/today"], () => page);
s.pages["/config"] = c.pages["/config"];
const out = { offer: mine, wrong, failed, customer: { pages: c.pages, acts: c.acts }, shop: { pages: s.pages, acts: s.acts } };
writeFileSync(new URL("../src/demo-data.json", import.meta.url), JSON.stringify(out));
console.log("Recorded", Object.keys(c.pages).length + Object.keys(s.pages).length, "pages");
