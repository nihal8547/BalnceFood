import type { Market } from "@daraj/shared";
import { fail } from "./errors";

const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** Accepts what people type (55123456, +974 5512 3456, Arabic digits) and returns +97455123456. */
export function toE164(input: string, m: Market): string {
  const raw = latin(input).replace(/[^\d+]/g, "");
  let n = raw.replace(/\+/g, "");
  if (raw.startsWith("+") || n.startsWith("00")) {
    n = n.replace(/^00/, "");
    if (!n.startsWith(m.dial)) return fail(400, "phone_invalid");
    n = n.slice(m.dial.length);
  } else if (n.length === m.dial.length + m.phoneDigits && n.startsWith(m.dial)) n = n.slice(m.dial.length);
  n = n.replace(/^0/, "");
  if (n.length !== m.phoneDigits) return fail(400, "phone_invalid");
  return `+${m.dial}${n}`;
}
export const maskPhone = (p: string) => `${p.slice(0, 6)}••••${p.slice(-2)}`;
/** +97455123456 becomes +974 5512 3456 */
export const prettyPhone = (p: string, dial: string) => {
  if (!p.startsWith(`+${dial}`)) return p;
  const n = p.slice(dial.length + 1);
  return `+${dial} ${n.length === 9 ? `${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}` : n.length === 8 ? `${n.slice(0, 4)} ${n.slice(4)}` : n}`;
};

export function ibanOk(input: string) {
  const s = input.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  // The two countries next door are here so that a mistyped IBAN is caught at once.
  const length: Record<string, number> = { QA: 29, SA: 24, AE: 23 };
  if (length[s.slice(0, 2)] && s.length !== length[s.slice(0, 2)]) return false;
  const n = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let r = 0;
  for (const d of n) r = (r * 10 + Number(d)) % 97;
  return r === 1;
}
