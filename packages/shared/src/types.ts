import type { Allergen, Category, ComplaintReason, FoodIcon, Market, PayMethod, Permission, RatingTag, ShopKind } from "./market";

/** Shapes the API returns. Money is always an integer in the smallest unit (halalas, dirhams, paise). Times are ready-to-show labels. */
export type Lang = "en" | "ar";
export type ApiError = { error: string; message: string; retryAfter?: number; details?: unknown };

export type PhoneCountry = { code: string; name: string; dial: string; flag: string; example: string };
export type AppConfig = {
  appName: string;
  maintenance: boolean;
  supportPhone: string;
  supportWhatsapp: string;
  market: Market;
  /** Where a phone number may be from. The first one is picked at the start. */
  phoneCountries: PhoneCountry[];
  terms: string;
  privacy: string;
  mapTiles: string;
  mapAttribution: string;
  testPayments: boolean;
  testOtp: boolean;
};

export type StepView = { price: number; label: string; state: "past" | "now" | "next" };
export type OfferState = "scheduled" | "live" | "sold_out" | "paused" | "ended";
export type OfferCard = {
  id: string;
  title: string;
  icon: FoodIcon;
  photoUrl: string | null;
  category: Category;
  veg: boolean;
  shop: { id: string; name: string; area: string; lat: number; lng: number };
  distanceM: number | null;
  distanceLabel: string | null;
  usualPrice: number;
  price: number;
  steps: StepView[];
  next: { price: number; label: string; inSec: number; last: boolean } | null;
  left: number;
  state: OfferState;
};
export type OfferDetail = OfferCard & {
  contents: string;
  madeLabel: string;
  eatBeforeLabel: string;
  pickupEndLabel: string;
  allergens: Allergen[];
  kitchenAllergens: Allergen[];
  saved: boolean;
  alert: { id: string; kind: "price" | "last_one"; price: number | null } | null;
  soldOutLabel: string | null;
  lastSoldPrice: number | null;
};
export type HomeView = {
  area: { id: string | null; name: string; city: string };
  radiusM: number;
  unread: number;
  featured: OfferCard | null;
  offers: OfferCard[];
  startAlertOn: boolean;
};
export type AreaView = { id: string; name: string; city: string; lat: number; lng: number; shops: number };
export type ShopPublic = {
  id: string;
  name: string;
  kind: ShopKind;
  area: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  photoUrl: string | null;
  isOpen: boolean;
  closesLabel: string;
  rating: number | null;
  ratingCount: number;
  usualOfferTime: string | null;
  distanceLabel: string | null;
  saved: boolean;
  offers: OfferCard[];
  reviews: { id: string; name: string; stars: number; text: string }[];
};

export type OrderStatus = "held" | "paid" | "picked_up" | "expired" | "cancelled" | "refunded" | "no_show";
export type OrderView = {
  id: string;
  status: OrderStatus;
  code: string | null;
  qr: string | null;
  offer: { id: string; title: string; icon: FoodIcon };
  shop: { id: string; name: string; area: string; address: string; phone: string; lat: number; lng: number };
  qty: number;
  maxQty: number;
  unitPrice: number;
  usualTotal: number;
  foodTotal: number;
  fee: number;
  total: number;
  holdSecondsLeft: number;
  pickupEndLabel: string;
  pickupSecondsLeft: number;
  distanceLabel: string | null;
  walkMinutes: number | null;
  dateLabel: string;
  payMethods: PayMethod[];
  canRate: boolean;
  canComplain: boolean;
};
export type NotificationView = { id: string; kind: string; title: string; body: string; timeLabel: string; today: boolean; read: boolean; link: string | null };
export type AlertPrefs = { priceReached: boolean; savedShops: boolean; pickupEnding: boolean; nearby: boolean; promos: boolean; quietNight: boolean };
export type Me = {
  id: string;
  name: string | null;
  phone: string;
  lang: Lang;
  area: { id: string; name: string; city: string } | null;
  radiusM: number;
  savedTotal: number;
  orderCount: number;
  savedShopCount: number;
  alerts: AlertPrefs;
  shop: { id: string; name: string; status: ShopStatus; isOwner: boolean } | null;
};
export type AuthTokens = { accessToken: string; refreshToken: string; expiresInSec: number };

export type ShopStatus = "pending" | "needs_info" | "approved" | "paused" | "rejected";
export type MyShop = {
  id: string;
  name: string;
  kind: ShopKind;
  status: ShopStatus;
  reviewNote: string | null;
  area: string;
  address: string;
  openTime: string;
  closeTime: string;
  hoursLabel: string;
  isOpen: boolean;
  rating: number | null;
  ratingCount: number;
  ibanMasked: string;
  licenceOk: boolean;
  remindDaily: boolean;
  phone: string;
  timeline: { receivedLabel: string; licenceLabel: string | null; visitLabel: string | null; approvedLabel: string | null };
  staff: { id: string; phone: string; name: string | null }[];
};
export type ShopOfferView = OfferCard & {
  qtyTotal: number;
  sold: number;
  soldPerStep: number[];
  foodSold: number;
  commission: number;
  commissionPct: number;
  net: number;
  held: boolean;
  pickupEndLabel: string;
};
export type ShopToday = {
  shop: { id: string; name: string; isOpen: boolean; status: ShopStatus };
  dateLabel: string;
  netToday: number;
  boxesToday: number;
  offers: ShopOfferView[];
  toPickUp: number;
  pickupUntilLabel: string | null;
  canRepeat: boolean;
};
export type ShopItem = { id: string; title: string; icon: FoodIcon; contents: string; category: Category; veg: boolean; usualPrice: number; allergens: Allergen[] };
export type PricePreview = { steps: { price: number; label: string }[]; netMin: number; netMax: number; commissionPct: number };
export type ShopOrderRow = { id: string; code: string; name: string; qty: number; foodTotal: number; status: OrderStatus; timeLabel: string | null; title: string; icon: FoodIcon };
export type ShopEarnings = {
  total7: number;
  days: { label: string; net: number; today: boolean }[];
  arrivesTomorrow: number;
  today: { boxes: number; food: number; commission: number; net: number; commissionPct: number };
};

export type AdminRole = "super_admin" | "admin";
export type AdminMe = { id: string; name: string; email: string; role: AdminRole; permissions: Permission[]; mustChangePassword: boolean };
export type AdminToday = {
  dateLabel: string;
  boxes: number;
  food: number;
  income: number;
  soldPct: number;
  activeShops: number;
  perStep: number[];
  week: { label: string; boxes: number; food: number }[];
  attention: { complaints: number; oldestComplaintHours: number; newShops: number; payouts: number };
};
export type AdminShopRow = { id: string; name: string; area: string; licenceOk: boolean; status: ShopStatus; rating: number | null; createdLabel: string };
export type AdminShopDetail = AdminShopRow & {
  nameEn: string; nameAr: string; kind: ShopKind; address: string; phone: string; ownerName: string | null; ownerPhone: string;
  crNumber: string; licenceNumber: string; iban: string; ibanOk: boolean; visitLabel: string | null; visitDone: boolean; reviewNote: string | null;
  photoId: string | null; lat: number; lng: number; commissionPct: number | null; sales: { orders: number; food: number };
};
export type AdminComplaint = {
  id: string; reason: ComplaintReason; status: "open" | "refunded" | "rejected"; ageMinutes: number; ageLabel: string; customer: string; customerPhone: string; shop: string; shopId: string; shopPhone: string;
  shopPaused: boolean; orderCode: string; total: number; text: string; photoId: string | null; madeLabel: string; pickedLabel: string | null; foodSafety: boolean; resolution: string | null; resolvedLabel: string | null;
};
export type PayoutRow = { id: string | null; shopId: string; shop: string; day: string; dayLabel: string; boxes: number; food: number; commission: number; adjustment: number; net: number; iban: string; status: "running" | "ready" | "open_complaint" | "check_iban" | "sent"; sentLabel: string | null };
export type AdminOrderRow = { id: string; code: string | null; customer: string; phone: string; shop: string; title: string; qty: number; total: number; status: OrderStatus; dateLabel: string };
export type AdminOfferRow = { id: string; shop: string; title: string; icon: FoodIcon; price: number; steps: number[]; left: number; total: number; state: OfferState; endsLabel: string };
export type AdminCustomerRow = { id: string; name: string | null; phone: string; orders: number; spent: number; blocked: boolean; joinedLabel: string; isShop: boolean };
export type AdminUserRow = { id: string; name: string; email: string; role: AdminRole; permissions: Permission[]; active: boolean; lastLoginLabel: string | null };
export type AuditRow = { id: string; admin: string; action: string; target: string; detail: string; timeLabel: string };
export type OtpSettings = {
  enabled: boolean; testMode: boolean; baseUrl: string; path: string; method: "POST" | "GET"; auth: "bearer" | "header" | "query" | "none"; authName: string;
  apiKeySet: boolean; apiKeyHint: string; body: string; contentType: "json" | "form"; phoneFormat: "plus" | "digits"; successField: string; successValue: string; messageEn: string; messageAr: string;
};
export type OtpLogRow = { id: string; phone: string; status: "sent" | "failed"; detail: string; ms: number; timeLabel: string };
/** Clock times, like 19:00. */
export type OfferTimes = { madeAt: string; start: string; pickupEnd: string; eatBefore: string };
export type PushSettings = { enabled: boolean; fcmProject: string; fcmEmail: string; fcmReady: boolean; apnsKeyId: string; apnsTeamId: string; apnsBundleId: string; apnsSandbox: boolean; apnsReady: boolean };
/** Counts are for the last seven days. */
export type PushStats = { android: number; ios: number; sent: number; failed: number; gone: number; promoPeople: number; lastError: string | null };
export type PushTestResult = { platform: "android" | "ios"; ok: boolean; detail: string };
export type PricingSettings = { commissionPct: number; platformFee: number; stepMinutes: number; stepCount: number; holdMinutes: number; lastBuyMinutes: number };
export type GeneralSettings = { appNameEn: string; appNameAr: string; supportPhone: string; supportWhatsapp: string; maintenance: boolean; termsEn: string; termsAr: string; privacyEn: string; privacyAr: string };
export type { RatingTag };
