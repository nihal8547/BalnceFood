import type { PayMethod } from "@daraj/shared";
import { config } from "../config";

/**
 * One interface for every payment company. To go live, add a provider here (for example Moyasar, Tap or MyFatoorah),
 * return it from `paymentProvider`, and nothing else in the app has to change.
 */
export type Charge = { orderId: string; paymentId: string; amount: number; currency: string; method: PayMethod; simulateFailure: boolean };
export type ChargeResult = { ok: true; ref: string } | { ok: false; reason: string };
export interface PaymentProvider {
  name: string;
  /** Must be safe to repeat with the same paymentId. */
  charge(c: Charge): Promise<ChargeResult>;
  refund(p: { paymentId: string; ref: string; amount: number; currency: string }): Promise<ChargeResult>;
}

/** Approves everything without moving money. Works only while ALLOW_TEST_PAYMENTS is on. */
const testProvider: PaymentProvider = {
  name: "test",
  charge: async (c) => (c.simulateFailure ? { ok: false, reason: "declined (test)" } : { ok: true, ref: `test_${c.paymentId}` }),
  refund: async (p) => ({ ok: true, ref: `refund_${p.paymentId}` }),
};

export const testPayments = () => config.ALLOW_TEST_PAYMENTS;
export const paymentProvider = (): PaymentProvider | null => (testPayments() ? testProvider : null);
