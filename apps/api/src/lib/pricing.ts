/** The whole price model: a price that steps down on a clock. No database here, so it is easy to test. */
export type PricedOffer = {
  prices: number[]; stepMinutes: number; heldStep: number | null; startsAt: Date; pickupEnd: Date; qtyLeft: number; status: "live" | "paused" | "ended";
};

/** Even steps from the first price to the last, rounded to a whole unit of money. */
export function buildSteps(first: number, last: number, count: number) {
  return Array.from({ length: count }, (_, i) => (i === 0 ? first : i === count - 1 ? last : Math.round((first - ((first - last) * i) / (count - 1)) / 100) * 100));
}

export function stepAt(o: PricedOffer, now: Date) {
  if (o.heldStep !== null) return o.heldStep;
  const i = Math.floor((now.getTime() - o.startsAt.getTime()) / (o.stepMinutes * 60_000));
  return Math.min(o.prices.length - 1, Math.max(0, i));
}
export const priceAt = (o: PricedOffer, now: Date) => o.prices[stepAt(o, now)]!;
export const stepStart = (o: PricedOffer, i: number) => new Date(o.startsAt.getTime() + i * o.stepMinutes * 60_000);

export function stateOf(o: PricedOffer, now: Date, lastBuyMinutes: number) {
  if (o.status === "ended" || now.getTime() >= o.pickupEnd.getTime() - lastBuyMinutes * 60_000) return "ended" as const;
  if (o.status === "paused") return "paused" as const;
  if (o.qtyLeft <= 0) return "sold_out" as const;
  if (now < o.startsAt) return "scheduled" as const;
  return "live" as const;
}

export function nextDrop(o: PricedOffer, now: Date) {
  if (o.heldStep !== null) return null;
  const i = now < o.startsAt ? 0 : stepAt(o, now) + 1;
  if (i >= o.prices.length) return null;
  return { step: i, price: o.prices[i]!, at: stepStart(o, i), last: i === o.prices.length - 1 };
}

export const commissionOf = (food: number, pct: number) => Math.round((food * pct) / 100);
