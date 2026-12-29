import { sql } from "drizzle-orm";
import { boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * The single source of truth for the database. Change it here, then run `npm run db:generate`
 * to write a migration and `npm run db:migrate` to apply it.
 * Money is an integer in the smallest unit (dirhams, halalas, paise).
 */
const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();

export const langEnum = pgEnum("lang", ["en", "ar"]);
export const platformEnum = pgEnum("platform", ["android", "ios"]);
export const shopKind = pgEnum("shop_kind", ["bakery", "restaurant", "home_kitchen", "catering"]);
export const shopStatus = pgEnum("shop_status", ["pending", "needs_info", "approved", "paused", "rejected"]);
export const foodIcon = pgEnum("food_icon", ["fatayer", "bread", "cake", "kabsa", "tamees"]);
export const category = pgEnum("category", ["bakery", "meals", "snacks", "cake"]);
export const offerStatus = pgEnum("offer_status", ["live", "paused", "ended"]);
export const orderStatus = pgEnum("order_status", ["held", "paid", "picked_up", "expired", "cancelled", "refunded", "no_show"]);
export const paymentStatus = pgEnum("payment_status", ["started", "paid", "failed", "refunded"]);
export const complaintReason = pgEnum("complaint_reason", ["closed", "sold_out", "bad_food", "wrong_item", "no_show"]);
export const complaintStatus = pgEnum("complaint_status", ["open", "refunded", "rejected"]);
export const alertKind = pgEnum("alert_kind", ["price", "last_one"]);
export const payoutStatus = pgEnum("payout_status", ["pending", "sent"]);
export const adminRole = pgEnum("admin_role", ["super_admin", "admin"]);
export const fileKind = pgEnum("file_kind", ["shop", "complaint", "offer"]);

export const areas = pgTable("areas", {
  id: id(),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
  cityEn: text("city_en").notNull(),
  cityAr: text("city_ar").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  active: boolean("active").notNull().default(true),
});

export const users = pgTable("users", {
  id: id(),
  phone: text("phone").notNull().unique(),
  name: text("name"),
  lang: langEnum("lang").notNull().default("en"),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  radiusM: integer("radius_m").notNull().default(2000),
  alertPrice: boolean("alert_price").notNull().default(true),
  alertSaved: boolean("alert_saved").notNull().default(true),
  alertPickup: boolean("alert_pickup").notNull().default(true),
  alertNearby: boolean("alert_nearby").notNull().default(false),
  alertPromos: boolean("alert_promos").notNull().default(false),
  quietNight: boolean("quiet_night").notNull().default(true),
  blocked: boolean("blocked").notNull().default(false),
  createdAt: createdAt(),
});

export const admins = pgTable("admins", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: adminRole("role").notNull().default("admin"),
  permissions: text("permissions").array().notNull().default(sql`'{}'::text[]`),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  lastLoginAt: ts("last_login_at"),
  createdAt: createdAt(),
});

/** One row per signed-in device. The refresh token is stored only as a hash and changes on every use. */
export const sessions = pgTable("sessions", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  adminId: uuid("admin_id").references(() => admins.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  previousHash: text("previous_hash"),
  rotatedAt: ts("rotated_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("sessions_user").on(t.userId),
  index("sessions_admin").on(t.adminId),
  index("sessions_previous").on(t.previousHash),
  check("sessions_owner", sql`num_nonnulls(${t.userId}, ${t.adminId}) = 1`),
]);

/** One row per phone that may be sent push notifications. It goes when the person signs out, because it belongs to the session. */
export const devices = pgTable("devices", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id").notNull().unique().references(() => sessions.id, { onDelete: "cascade" }),
  platform: platformEnum("platform").notNull(),
  token: text("token").notNull().unique(),
  seenAt: ts("seen_at").notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [index("devices_user").on(t.userId)]);

export const files = pgTable("files", {
  id: id(),
  kind: fileKind("kind").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const shops = pgTable("shops", {
  id: id(),
  ownerId: uuid("owner_id").notNull().unique().references(() => users.id),
  nameEn: text("name_en").notNull(),
  nameAr: text("name_ar").notNull(),
  kind: shopKind("kind").notNull(),
  areaId: uuid("area_id").notNull().references(() => areas.id),
  addressEn: text("address_en").notNull().default(""),
  addressAr: text("address_ar").notNull().default(""),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  phone: text("phone").notNull(),
  crNumber: text("cr_number").notNull(),
  licenceNumber: text("licence_number").notNull(),
  iban: text("iban").notNull(),
  photoId: uuid("photo_id").references(() => files.id, { onDelete: "set null" }),
  openTime: text("open_time").notNull().default("08:00"),
  closeTime: text("close_time").notNull().default("22:00"),
  isOpen: boolean("is_open").notNull().default(true),
  kitchenAllergens: text("kitchen_allergens").array().notNull().default(sql`'{}'::text[]`),
  remindDaily: boolean("remind_daily").notNull().default(true),
  status: shopStatus("status").notNull().default("pending"),
  licenceOkAt: ts("licence_ok_at"),
  ibanOkAt: ts("iban_ok_at"),
  visitAt: ts("visit_at"),
  visitDoneAt: ts("visit_done_at"),
  approvedAt: ts("approved_at"),
  reviewNote: text("review_note"),
  /** Overrides the general commission for this shop. */
  commissionPct: smallint("commission_pct"),
  createdAt: createdAt(),
}, (t) => [index("shops_status").on(t.status), index("shops_area").on(t.areaId)]);

export const shopStaff = pgTable("shop_staff", {
  id: id(),
  shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
  phone: text("phone").notNull().unique(),
  name: text("name"),
  createdAt: createdAt(),
}, (t) => [index("staff_shop").on(t.shopId)]);

export const shopItems = pgTable("shop_items", {
  id: id(),
  shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
  titleEn: text("title_en").notNull(),
  titleAr: text("title_ar").notNull(),
  contentsEn: text("contents_en").notNull(),
  contentsAr: text("contents_ar").notNull(),
  icon: foodIcon("icon").notNull(),
  category: category("category").notNull(),
  veg: boolean("veg").notNull(),
  usualPrice: integer("usual_price").notNull(),
  allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
  createdAt: createdAt(),
}, (t) => [index("items_shop").on(t.shopId)]);

export const offers = pgTable("offers", {
  id: id(),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  titleEn: text("title_en").notNull(),
  titleAr: text("title_ar").notNull(),
  contentsEn: text("contents_en").notNull(),
  contentsAr: text("contents_ar").notNull(),
  icon: foodIcon("icon").notNull(),
  category: category("category").notNull(),
  veg: boolean("veg").notNull(),
  allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
  usualPrice: integer("usual_price").notNull(),
  /** Highest first. Step n starts at starts_at + n * step_minutes. */
  prices: integer("prices").array().notNull(),
  stepMinutes: integer("step_minutes").notNull(),
  /** Set when the shop holds the price. */
  heldStep: smallint("held_step"),
  qtyTotal: integer("qty_total").notNull(),
  qtyLeft: integer("qty_left").notNull(),
  madeAt: ts("made_at").notNull(),
  eatBefore: ts("eat_before").notNull(),
  startsAt: ts("starts_at").notNull(),
  pickupEnd: ts("pickup_end").notNull(),
  status: offerStatus("status").notNull().default("live"),
  endedAt: ts("ended_at"),
  soldOutAt: ts("sold_out_at"),
  announcedAt: ts("announced_at"),
  createdAt: createdAt(),
}, (t) => [
  index("offers_live").on(t.status, t.pickupEnd),
  index("offers_shop").on(t.shopId, t.startsAt),
  check("offers_qty", sql`${t.qtyLeft} >= 0 and ${t.qtyLeft} <= ${t.qtyTotal}`),
]);

export const payouts = pgTable("payouts", {
  id: id(),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  day: date("day", { mode: "string" }).notNull(),
  boxes: integer("boxes").notNull(),
  food: integer("food").notNull(),
  commission: integer("commission").notNull(),
  /** Refunds made after an earlier payout was already sent (negative). */
  adjustment: integer("adjustment").notNull().default(0),
  net: integer("net").notNull(),
  status: payoutStatus("status").notNull().default("pending"),
  sentAt: ts("sent_at"),
  sentBy: uuid("sent_by").references(() => admins.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("payouts_shop_day").on(t.shopId, t.day), index("payouts_status").on(t.status)]);

export const orders = pgTable("orders", {
  id: id(),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  code: text("code"),
  qty: integer("qty").notNull(),
  unitPrice: integer("unit_price").notNull(),
  step: smallint("step").notNull(),
  foodTotal: integer("food_total").notNull(),
  fee: integer("fee").notNull(),
  total: integer("total").notNull(),
  commission: integer("commission").notNull(),
  commissionPct: smallint("commission_pct").notNull(),
  status: orderStatus("status").notNull().default("held"),
  holdExpiresAt: ts("hold_expires_at").notNull(),
  payMethod: text("pay_method"),
  paidAt: ts("paid_at"),
  pickedUpAt: ts("picked_up_at"),
  refundedAt: ts("refunded_at"),
  pickupReminderAt: ts("pickup_reminder_at"),
  payoutId: uuid("payout_id").references(() => payouts.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  index("orders_user").on(t.userId, t.createdAt),
  index("orders_shop").on(t.shopId, t.paidAt),
  index("orders_offer").on(t.offerId, t.status),
  index("orders_holds").on(t.holdExpiresAt).where(sql`${t.status} = 'held'`),
  uniqueIndex("orders_code").on(t.shopId, t.code).where(sql`${t.status} = 'paid'`),
  uniqueIndex("orders_one_hold").on(t.userId, t.offerId).where(sql`${t.status} = 'held'`),
  check("orders_qty", sql`${t.qty} > 0`),
]);

export const payments = pgTable("payments", {
  id: id(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  provider: text("provider").notNull(),
  providerRef: text("provider_ref"),
  method: text("method").notNull(),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull(),
  status: paymentStatus("status").notNull().default("started"),
  failure: text("failure"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("payments_order").on(t.orderId), uniqueIndex("payments_one_paid").on(t.orderId).where(sql`${t.status} in ('paid','refunded')`)]);

/** A refund on an order whose payout had already gone out. Taken off the shop's next payout. */
export const payoutAdjustments = pgTable("payout_adjustments", {
  id: id(),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  orderId: uuid("order_id").notNull().unique().references(() => orders.id),
  amount: integer("amount").notNull(),
  payoutId: uuid("payout_id").references(() => payouts.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const reviews = pgTable("reviews", {
  id: id(),
  orderId: uuid("order_id").notNull().unique().references(() => orders.id),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  stars: smallint("stars").notNull(),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  text: text("text").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("reviews_shop").on(t.shopId, t.createdAt), check("reviews_stars", sql`${t.stars} between 1 and 5`)]);

export const complaints = pgTable("complaints", {
  id: id(),
  orderId: uuid("order_id").notNull().unique().references(() => orders.id),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  reason: complaintReason("reason").notNull(),
  text: text("text").notNull().default(""),
  photoId: uuid("photo_id").references(() => files.id, { onDelete: "set null" }),
  status: complaintStatus("status").notNull().default("open"),
  resolution: text("resolution"),
  resolvedBy: uuid("resolved_by").references(() => admins.id, { onDelete: "set null" }),
  resolvedAt: ts("resolved_at"),
  createdAt: createdAt(),
}, (t) => [index("complaints_status").on(t.status, t.createdAt), index("complaints_shop").on(t.shopId, t.status)]);

export const savedShops = pgTable("saved_shops", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  shopId: uuid("shop_id").notNull().references(() => shops.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.shopId] }), index("saved_shop").on(t.shopId)]);

export const priceAlerts = pgTable("price_alerts", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  offerId: uuid("offer_id").notNull().references(() => offers.id, { onDelete: "cascade" }),
  kind: alertKind("kind").notNull(),
  price: integer("price"),
  sentAt: ts("sent_at"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("alerts_one").on(t.userId, t.offerId), index("alerts_waiting").on(t.offerId).where(sql`${t.sentAt} is null`)]);

/** "Tell me when offers start" for a place that has none right now. */
export const startAlerts = pgTable("start_alerts", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

/** The text is written when it is read, so it follows the person's language. */
export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  params: jsonb("params").notNull().$type<Record<string, string | number>>(),
  link: text("link"),
  readAt: ts("read_at"),
  /** When the push message for this row is due. Empty once it was sent, or when there is nobody to send it to. */
  pushAt: ts("push_at").defaultNow(),
  pushTries: smallint("push_tries").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index("notifications_user").on(t.userId, t.createdAt), index("notifications_push").on(t.pushAt).where(sql`${t.pushAt} is not null`)]);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const otpLog = pgTable("otp_log", {
  id: id(),
  phoneMasked: text("phone_masked").notNull(),
  ok: boolean("ok").notNull(),
  detail: text("detail").notNull(),
  ms: integer("ms").notNull(),
  createdAt: createdAt(),
}, (t) => [index("otp_log_time").on(t.createdAt)]);

export const auditLog = pgTable("audit_log", {
  id: id(),
  adminId: uuid("admin_id").references(() => admins.id, { onDelete: "set null" }),
  adminName: text("admin_name").notNull(),
  action: text("action").notNull(),
  target: text("target").notNull().default(""),
  detail: text("detail").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("audit_time").on(t.createdAt)]);
