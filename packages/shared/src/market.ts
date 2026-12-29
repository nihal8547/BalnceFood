/** Everything that changes when the launch country changes. The super admin picks a preset, then edits it. */
export type PayMethod = "apple_pay" | "mada" | "naps" | "benefit" | "upi" | "card";

export type Market = {
  country: string;
  countryEn: string;
  countryAr: string;
  currency: string;
  symbolEn: string;
  symbolAr: string;
  dial: string;
  /** Digits after the country code. */
  phoneDigits: number;
  phoneExample: string;
  timezone: string;
  payMethods: PayMethod[];
};

export const MARKETS: Record<string, Market> = {
  SA: { country: "SA", countryEn: "Saudi Arabia", countryAr: "السعودية", currency: "SAR", symbolEn: "SAR", symbolAr: "ر.س", dial: "966", phoneDigits: 9, phoneExample: "50 123 4567", timezone: "Asia/Riyadh", payMethods: ["apple_pay", "mada", "card"] },
  QA: { country: "QA", countryEn: "Qatar", countryAr: "قطر", currency: "QAR", symbolEn: "QAR", symbolAr: "ر.ق", dial: "974", phoneDigits: 8, phoneExample: "5512 3456", timezone: "Asia/Qatar", payMethods: ["apple_pay", "naps", "card"] },
  AE: { country: "AE", countryEn: "United Arab Emirates", countryAr: "الإمارات", currency: "AED", symbolEn: "AED", symbolAr: "د.إ", dial: "971", phoneDigits: 9, phoneExample: "50 123 4567", timezone: "Asia/Dubai", payMethods: ["apple_pay", "card"] },
  IN: { country: "IN", countryEn: "India", countryAr: "الهند", currency: "INR", symbolEn: "₹", symbolAr: "₹", dial: "91", phoneDigits: 10, phoneExample: "98765 43210", timezone: "Asia/Kolkata", payMethods: ["upi", "card"] },
};

export const PERMISSIONS = ["shops", "offers", "orders", "complaints", "payouts", "customers"] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const CATEGORIES = ["bakery", "meals", "snacks", "cake"] as const;
export type Category = (typeof CATEGORIES)[number];
export const ALLERGENS = ["wheat", "milk", "eggs", "nuts"] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const SHOP_KINDS = ["bakery", "restaurant", "home_kitchen", "catering"] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];
export const FOOD_ICONS = ["fatayer", "bread", "cake", "kabsa", "tamees"] as const;
export type FoodIcon = (typeof FOOD_ICONS)[number];
export const COMPLAINT_REASONS = ["closed", "sold_out", "bad_food", "wrong_item", "no_show"] as const;
export type ComplaintReason = (typeof COMPLAINT_REASONS)[number];
export const RATING_TAGS = ["fresh", "portion", "quick", "friendly"] as const;
export type RatingTag = (typeof RATING_TAGS)[number];
