import type { AuthTokens } from "@daraj/shared";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

/**
 * The browser only ever talks to this route. It keeps the sign-in tokens in httpOnly cookies, so page scripts can never read them,
 * and passes every request to the API. No rules live here: the API decides who may do what.
 */
export const dynamic = "force-dynamic";
const API = (process.env.API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const COOKIE = { httpOnly: true, secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1", sameSite: "strict", path: "/" } as const;
const say = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

const renewals = new Map<string, Promise<AuthTokens | null>>();
/** Several requests can find an old token at once. They share one renewal, kept a short while for late ones. */
function renew(refreshToken: string) {
  let p = renewals.get(refreshToken);
  if (!p) {
    p = fetch(`${API}/admin/auth/refresh`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refreshToken }), cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<AuthTokens>) : null)).catch(() => null);
    renewals.set(refreshToken, p);
    setTimeout(() => renewals.delete(refreshToken), 30_000).unref?.();
  }
  return p;
}

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.map(encodeURIComponent).join("/");
  const write = req.method !== "GET";
  // Another site must not be able to send a change from a signed-in browser.
  if (write) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return say(403, "forbidden", "Forbidden");
  }
  const jar = await cookies();
  const lang = jar.get("lang")?.value === "ar" ? "ar" : "en";
  const body = write ? await req.text() : undefined;
  const from = req.headers.get("x-forwarded-for");
  const send = (token?: string, override?: string) => fetch(`${API}/admin/${path}${req.nextUrl.search}`, {
    method: req.method, cache: "no-store", body: override ?? (body || undefined),
    headers: { "accept-language": lang, ...(body || override ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(from ? { "x-forwarded-for": from } : {}) },
  });
  const keep = (t: AuthTokens) => {
    jar.set("at", t.accessToken, { ...COOKIE, maxAge: t.expiresInSec });
    jar.set("rt", t.refreshToken, { ...COOKIE, maxAge: 60 * 60 * 24 * 30 });
  };
  try {
    if (path === "auth/login") {
      const r = await send();
      const data = await r.json();
      if (!r.ok) return Response.json(data, { status: r.status });
      const { tokens, ...rest } = "tokens" in data ? data : { tokens: data };
      keep(tokens);
      return Response.json({ ok: true, ...rest });
    }
    if (path === "auth/logout") {
      const refreshToken = jar.get("rt")?.value;
      if (refreshToken) await send(undefined, JSON.stringify({ refreshToken })).catch(() => null);
      jar.delete("at");
      jar.delete("rt");
      return Response.json({ ok: true });
    }
    if (path.startsWith("auth/")) return say(404, "not_found", "Not found");
    const rt = jar.get("rt")?.value;
    let r = await send(jar.get("at")?.value);
    if (r.status === 401 && rt) {
      const t = await renew(rt);
      if (t) {
        keep(t);
        r = await send(t.accessToken);
      } else {
        jar.delete("at");
        jar.delete("rt");
      }
    }
    const headers = new Headers({ "content-type": r.headers.get("content-type") ?? "application/json", "cache-control": r.headers.get("cache-control") ?? "no-store" });
    for (const h of ["content-disposition", "retry-after"]) if (r.headers.has(h)) headers.set(h, r.headers.get(h)!);
    return new Response(r.body, { status: r.status, headers });
  } catch {
    return say(502, "offline", lang === "ar" ? "تعذّر الوصول إلى الخادم." : "We could not reach the server.");
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
