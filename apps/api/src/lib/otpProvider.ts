import type { Lang } from "@daraj/shared";
import { isProd } from "../config";
import { db, t } from "../db";
import { open } from "./crypto";
import { maskPhone } from "./phone";
import { getSetting, type OtpConfig } from "./settings";

const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i;

/** The provider address comes from the admin panel, so make sure it cannot point back into our own network. */
export function checkProviderUrl(base: string, path: string): URL | null {
  try {
    const u = new URL(path, base.endsWith("/") ? base : `${base}/`);
    if (path.startsWith("/")) u.href = new URL(base).origin + path;
    if (isProd && (u.protocol !== "https:" || PRIVATE.test(u.hostname))) return null;
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => vars[k] ?? all);
const fillDeep = (v: unknown, vars: Record<string, string>): unknown =>
  typeof v === "string" ? fill(v, vars)
  : Array.isArray(v) ? v.map((x) => fillDeep(x, vars))
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillDeep(x, vars)]))
  : v;

export function buildRequest(cfg: OtpConfig, apiKey: string, phone: string, otp: string, lang: Lang, app: string) {
  const to = cfg.phoneFormat === "digits" ? phone.replace("+", "") : phone;
  const message = fill(lang === "ar" ? cfg.messageAr : cfg.messageEn, { otp, app });
  const body = fillDeep(JSON.parse(cfg.body || "{}"), { phone: to, otp, message, lang, app, api_key: apiKey }) as Record<string, unknown>;
  const url = checkProviderUrl(cfg.baseUrl, cfg.path);
  if (!url) throw new Error("The address is not valid");
  const headers: Record<string, string> = { accept: "application/json" };
  if (apiKey) {
    if (cfg.auth === "bearer") headers.authorization = `Bearer ${apiKey}`;
    if (cfg.auth === "header") headers[cfg.authName || "x-api-key"] = apiKey;
    if (cfg.auth === "query") url.searchParams.set(cfg.authName || "api_key", apiKey);
  }
  const flat = () => Object.fromEntries(Object.entries(body).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  let payload: string | undefined;
  if (cfg.method === "GET") for (const [k, v] of Object.entries(flat())) url.searchParams.set(k, v);
  else if (cfg.contentType === "form") {
    headers["content-type"] = "application/x-www-form-urlencoded";
    payload = new URLSearchParams(flat()).toString();
  } else {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  return { url: url.toString(), init: { method: cfg.method, headers, body: payload } };
}

function success(cfg: OtpConfig, status: number, text: string) {
  if (status < 200 || status >= 300) return false;
  if (!cfg.successField) return true;
  try {
    const v = cfg.successField.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], JSON.parse(text));
    return cfg.successValue ? String(v) === cfg.successValue : Boolean(v);
  } catch {
    return false;
  }
}

/** Sends one code over WhatsApp through the provider set up in the admin panel, and logs the result without the code. */
export async function sendOtp(phone: string, otp: string, lang: Lang): Promise<{ ok: boolean; detail: string; ms: number }> {
  const cfg = await getSetting("otp");
  const general = await getSetting("general");
  const started = Date.now();
  let ok = false;
  let detail = "";
  try {
    const key = cfg.apiKeySealed ? open(cfg.apiKeySealed) : "";
    if (key === null) throw new Error("The saved API key cannot be read. Enter it again.");
    const { url, init } = buildRequest(cfg, key, phone, otp, lang, lang === "ar" ? general.appNameAr : general.appNameEn);
    const res = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) });
    const text = (await res.text()).slice(0, 2_000);
    ok = success(cfg, res.status, text);
    detail = `HTTP ${res.status}${ok ? "" : ` ${text.slice(0, 300)}`}`;
    for (const secret of [otp, key, encodeURIComponent(key ?? "")]) if (secret) detail = detail.replaceAll(secret, "•••");
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    detail = err.name === "TimeoutError" ? "No answer within 10 seconds" : err.cause?.code ?? err.message;
  }
  const ms = Date.now() - started;
  await db.insert(t.otpLog).values({ phoneMasked: maskPhone(phone), ok, detail: detail.trim(), ms });
  return { ok, detail: detail.trim(), ms };
}
