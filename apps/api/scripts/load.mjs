// Checks how the API holds up: normal traffic, then a flood from a few addresses while normal people keep using it.
// Start the API with TRUST_PROXY_HOPS=1 DEMO_MODE=true (never against a live server), then: node scripts/load.mjs [url]
import http from "node:http";
const base = new URL(process.argv[2] ?? "http://localhost:4100");
const agent = new http.Agent({ keepAlive: true, maxSockets: 400 });
const send = (method, path, { ip, token, body } = {}) => new Promise((done) => {
  const t0 = performance.now();
  const data = body && JSON.stringify(body);
  const r = http.request({ host: base.hostname, port: base.port, method, path, agent, headers: { "x-forwarded-for": ip ?? "10.0.0.1", ...(token && { authorization: `Bearer ${token}` }), ...(data && { "content-type": "application/json", "content-length": Buffer.byteLength(data) }) } }, (res) => {
    let s = ""; res.on("data", (c) => (s += c)).on("end", () => done({ status: res.statusCode, ms: performance.now() - t0, body: s }));
  });
  r.on("error", () => done({ status: 0, ms: performance.now() - t0, body: "" }));
  r.end(data);
});
const people = [];
for (let i = 0; i < 60; i++) {
  const ip = `172.20.${i}.1`, phone = `+9665710${String(Math.floor(Math.random() * 1e5)).padStart(5, "0")}`;
  await send("POST", "/auth/otp", { ip, body: { phone } });
  const v = await send("POST", "/auth/verify", { ip, body: { phone, code: "123456" } });
  if (v.status === 200) people.push({ ip, token: JSON.parse(v.body).tokens.accessToken });
}
const report = (name, list, sec) => {
  const ms = list.map((x) => x.ms).sort((a, b) => a - b), n = {};
  for (const x of list) n[x.status] = (n[x.status] ?? 0) + 1;
  console.log(name.padEnd(28), `${Math.round(list.length / sec)}/s`, `median ${ms[ms.length >> 1]?.toFixed(0)} ms`, `p95 ${ms[Math.floor(ms.length * 0.95)]?.toFixed(0)} ms`, "answers", JSON.stringify(n));
};
const pages = ["/home", "/offers?radiusM=10000", "/orders", "/me", "/offers?sort=price"];
const run = async (sec, flood) => {
  const good = [], bad = [], end = Date.now() + sec * 1000;
  // Each person asks for about three pages a second, under the 240 a minute limit.
  const person = async (p) => { let k = Math.floor(Math.random() * 5); while (Date.now() < end) { good.push(await send("GET", pages[k++ % 5], p)); await new Promise((r) => setTimeout(r, 250 + Math.random() * 100)); } };
  const attacker = async (i) => { while (Date.now() < end) bad.push(await send("GET", "/offers", { ip: `203.0.113.${i % 5}` })); };
  await Promise.all([...people.map(person), ...(flood ? Array.from({ length: 150 }, (_, i) => attacker(i)) : [])]);
  report(flood ? "people, during the flood" : "people, normal day", good, sec);
  if (flood) report("the flood (5 addresses)", bad, sec);
};
console.log(people.length, "people signed in");
await run(10, false);
await run(12, true);
agent.destroy();
