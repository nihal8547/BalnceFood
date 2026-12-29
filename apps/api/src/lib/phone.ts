import type { Lang, PhoneCountry } from "@daraj/shared";
import { getCountries, getCountryCallingCode, getExampleNumber, isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import examples from "libphonenumber-js/mobile/examples";
import { fail } from "./errors";
import { getSetting } from "./settings";

const dialOf = (c: string) => (isSupportedCountry(c) ? String(getCountryCallingCode(c)) : "");

/**
 * Accepts what people type (55123456, 0551 234 567, +974 5512 3456, Arabic digits) and returns +97455123456.
 * `country` is the one picked in the app. A number that starts with + or 00 says its own country.
 */
export function toE164(input: string, country: string, allowed?: string[]): string {
  const p = parsePhoneNumberFromString(input.trim().replace(/^(00|٠٠|۰۰)/, "+"), isSupportedCountry(country) ? country : undefined);
  // As long as the country's mobile numbers, or a range that is known. Countries open new ranges, so an unknown one is not refused for that alone.
  const usual = p?.country ? getExampleNumber(p.country, examples)?.nationalNumber.length : undefined;
  if (!p?.isPossible() || (usual && p.nationalNumber.length !== usual && !p.isValid())) return fail(400, "phone_invalid");
  if (allowed && !allowed.some((c) => dialOf(c) === p.countryCallingCode)) return fail(400, "phone_country");
  return p.number;
}
/** The countries people may sign in from. The launch country always comes first. */
export async function phoneCountryCodes() {
  const [{ country }, { countries }] = await Promise.all([getSetting("market"), getSetting("signin")]);
  return [...new Set([country, ...countries])].filter((c): c is CountryCode => isSupportedCountry(c));
}
/** A number typed in the app, checked against the countries the super admin allows. */
export async function phoneOf(input: string, country?: string) {
  const allowed = await phoneCountryCodes();
  if (country && !(allowed as string[]).includes(country)) return fail(400, "phone_country");
  return toE164(input, country ?? allowed[0] ?? "QA", allowed);
}

const names = { en: new Intl.DisplayNames(["en"], { type: "region" }), ar: new Intl.DisplayNames(["ar"], { type: "region" }) };
const view = (c: CountryCode, lang: Lang): PhoneCountry => {
  const dial = dialOf(c);
  return { code: c, name: names[lang].of(c) ?? c, dial, flag: String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0))), example: getExampleNumber(c, examples)?.formatInternational().slice(dial.length + 2) ?? "" };
};
export const phoneCountries = (codes: string[], lang: Lang): PhoneCountry[] => {
  const [first, ...rest] = codes.filter((c): c is CountryCode => isSupportedCountry(c)).map((c) => view(c, lang));
  return first ? [first, ...rest.sort((a, b) => a.name.localeCompare(b.name, lang))] : [];
};
export const isPhoneCountry = (c: string) => isSupportedCountry(c);
export const allPhoneCountries = (lang: Lang) => getCountries().map((c) => view(c, lang)).sort((a, b) => a.name.localeCompare(b.name, lang));

export const maskPhone = (p: string) => `${p.slice(0, 6)}••••${p.slice(-2)}`;
/** +97455123456 becomes +974 5512 3456 */
export const prettyPhone = (p: string) => parsePhoneNumberFromString(p)?.formatInternational() ?? p;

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
