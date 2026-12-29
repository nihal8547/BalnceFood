import type { ApiError, AuthTokens, Lang } from "@daraj/shared";
import { ApiFail } from "./api-fail";
import { demoRequest, demoStart } from "./demo";
import { store } from "./store";

/** Talks to the API and nothing else. Prices, stock and rules all come from the server. */
export { ApiFail };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

let base = "";
let lang: Lang = "en";
let tokens: { access: string; refresh: string } | null = null;
let demo = false;
let onSignedOut: () => void = () => {};
let words = { offline: "", noServer: "" };

export const api = {
  setBase: (u: string) => { base = u.replace(/\/+$/, ""); },
  base: () => base,
  setLang: (l: Lang, w: typeof words) => { lang = l; words = w; },
  setDemo: (as: "customer" | "shop" | null) => { demo = !!as; if (as) demoStart(as); },
  isDemo: () => demo,
  onSignedOut: (f: () => void) => { onSignedOut = f; },
  signedIn: () => !!tokens && !!base,
  async load() {
    const [access, refresh] = await Promise.all([store.get("access"), store.get("refresh")]);
    tokens = refresh ? { access: access ?? "", refresh } : null;
  },
  async setTokens(t: AuthTokens | null) {
    tokens = t ? { access: t.accessToken, refresh: t.refreshToken } : null;
    await Promise.all([store.set("access", tokens?.access ?? null), store.set("refresh", tokens?.refresh ?? null)]);
  },
  async signOut() {
    const refreshToken = tokens?.refresh;
    if (refreshToken && !demo && base) await send("POST", "/auth/logout", { refreshToken }).catch(() => null);
    await api.setTokens(null);
  },
  get: <T>(path: string) => call<T>("GET", path),
  post: <T = { ok: true }>(path: string, body: object = {}) => call<T>("POST", path, body),
  put: <T = { ok: true }>(path: string, body: object) => call<T>("PUT", path, body),
  patch: <T>(path: string, body: object) => call<T>("PATCH", path, body),
  del: <T>(path: string) => call<T>("DELETE", path),
  async upload(kind: "shop" | "complaint", photo: { uri: string; mimeType?: string | null; file?: Blob }) {
    if (demo || !base) return { id: "00000000-0000-4000-8000-000000000000" };
    const f = new FormData();
    if (photo.file) f.append("file", photo.file, "photo.jpg");
    else f.append("file", { uri: photo.uri, name: "photo.jpg", type: photo.mimeType ?? "image/jpeg" } as unknown as Blob);
    return call<{ id: string }>("POST", `/files?kind=${kind}`, f);
  },
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(method: Method, path: string, body?: object): Promise<Response> {
  if (!base) throw new ApiFail(0, "no_server", words.noServer);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), body instanceof FormData ? 60_000 : 20_000);
  const form = body instanceof FormData;
  try {
    return await fetch(base + path, {
      method, signal: stop.signal,
      headers: { accept: "application/json", "accept-language": lang, ...(tokens?.access && { authorization: `Bearer ${tokens.access}` }), ...(body && !form && { "content-type": "application/json" }) },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFail(0, "offline", words.offline);
  } finally {
    clearTimeout(timer);
  }
}

let renewing: Promise<boolean> | null = null;
/** Many screens can hit an old token at once; they all wait for one renewal. */
function renew(): Promise<boolean> {
  renewing ??= (async () => {
    const refreshToken = tokens?.refresh;
    if (!refreshToken) return false;
    const r = await send("POST", "/auth/refresh", { refreshToken });
    if (r.ok) {
      await api.setTokens((await r.json()) as AuthTokens);
      return true;
    }
    if (r.status === 401) {
      await api.setTokens(null);
      onSignedOut();
    }
    return false;
  })().finally(() => { renewing = null; });
  return renewing;
}

async function call<T>(method: Method, path: string, body?: object): Promise<T> {
  if (demo || !base) return demoRequest<T>(method, path, body as Record<string, unknown> | undefined, lang);
  let res = await send(method, path, body);
  if (res.status === 401 && tokens && !path.startsWith("/auth/") && (await renew())) res = await send(method, path, body);
  // When the server is busy, reading again after a moment is safe. Sending again is not.
  const after = Number(res.headers.get("retry-after") ?? 0);
  if (method === "GET" && [429, 503].includes(res.status) && after > 0 && after <= 5) {
    await wait(after * 1000 + Math.random() * 500);
    res = await send(method, path, body);
  }
  const data: unknown = await res.json().catch(() => null);
  if (res.ok) return data as T;
  const e = data as ApiError | null;
  throw new ApiFail(res.status, e?.error ?? "server", e?.message ?? words.noServer, e?.retryAfter, e?.details);
}
