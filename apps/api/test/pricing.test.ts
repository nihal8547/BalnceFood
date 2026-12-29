import { MARKETS } from "@daraj/shared";
import { describe, expect, it } from "vitest";
import { open, seal } from "../src/lib/crypto";
import { ibanOk, toE164 } from "../src/lib/phone";
import { buildSteps, nextDrop, priceAt, stateOf, type PricedOffer } from "../src/lib/pricing";
import { atLocal, clock, clockLong, dayKey } from "../src/lib/time";

const start = new Date("2026-12-29T16:00:00Z"); // 7 pm in Riyadh
const at = (min: number) => new Date(start.getTime() + min * 60_000);
const offer: PricedOffer = { prices: [3200, 2800, 2400, 2000], stepMinutes: 30, heldStep: null, startsAt: start, pickupEnd: at(150), qtyLeft: 4, status: "live" };

describe("price steps", () => {
  it("spreads the steps evenly in whole money", () => {
    expect(buildSteps(3200, 2000, 4)).toEqual([3200, 2800, 2400, 2000]);
    expect(buildSteps(5000, 2900, 4)).toEqual([5000, 4300, 3600, 2900]);
    expect(buildSteps(3000, 2500, 4)).toEqual([3000, 2800, 2700, 2500]);
  });
  it("drops exactly on the half hour and stops at the last step", () => {
    expect([0, 29.99, 30, 60, 90, 140].map((m) => priceAt(offer, at(m)))).toEqual([3200, 3200, 2800, 2400, 2000, 2000]);
    expect(nextDrop(offer, at(70))).toMatchObject({ price: 2000, last: true });
    expect(nextDrop(offer, at(95))).toBeNull();
  });
  it("stays put when the shop holds the price", () => {
    expect(priceAt({ ...offer, heldStep: 1 }, at(120))).toBe(2800);
    expect(nextDrop({ ...offer, heldStep: 1 }, at(10))).toBeNull();
  });
  it("stops selling shortly before pickup ends", () => {
    expect(stateOf(offer, at(-1), 15)).toBe("scheduled");
    expect(stateOf(offer, at(134), 15)).toBe("live");
    expect(stateOf(offer, at(135), 15)).toBe("ended");
    expect(stateOf({ ...offer, qtyLeft: 0 }, at(10), 15)).toBe("sold_out");
  });
});

describe("times, phones and keys", () => {
  it("uses the market's clock", () => {
    expect(clock(at(90), "Asia/Riyadh")).toBe("8:30");
    expect(clockLong(at(90), "Asia/Riyadh", "ar")).toBe("8:30 م");
    expect(atLocal("2026-12-29", "19:00", "Asia/Riyadh")).toEqual(start);
    expect(dayKey(new Date("2026-12-29T21:30:00Z"), "Asia/Riyadh")).toBe("2026-12-30");
  });
  it("reads phone numbers the way people type them", () => {
    for (const s of ["0501234567", "50 123 4567", "+966 50 123 4567", "00966501234567", "966501234567", "٠٥٠١٢٣٤٥٦٧"]) expect(toE164(s, "SA")).toBe("+966501234567");
    expect(toE164("5512 3456", "QA")).toBe("+97455123456");
    expect(() => toE164("12345", "SA")).toThrow();
    expect(toE164("+91 98765 43210", "QA", ["QA", "IN"])).toBe("+919876543210");
    expect(toE164("98765 43210", "IN", ["QA", "IN"])).toBe("+919876543210");
    expect(toE164("00919876543210", "QA", ["QA", "IN"])).toBe("+919876543210");
    expect(() => toE164("+91 98765 43210", "QA", ["QA"])).toThrow();
  });
  it("checks IBANs", () => {
    expect(ibanOk("SA03 8000 0000 6080 1016 7519")).toBe(true);
    expect(ibanOk("SA03 8000 0000 6080 1016 7518")).toBe(false);
    expect(ibanOk("QA58 DOHB 0000 1234 5678 90AB CDEF G")).toBe(true);
    expect(ibanOk("QA58 DOHB 0000 1234 5678 90AB CDEF")).toBe(false);
  });
  it("encrypts keys and notices tampering", () => {
    const s = seal("secret-key");
    expect(s).not.toContain("secret");
    expect(open(s)).toBe("secret-key");
    expect(open(s.slice(0, -4) + "AAAA")).toBeNull();
  });
});
