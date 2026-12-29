import type { Lang } from "@daraj/shared";

/** Every message a person can see, in both languages. */
const MESSAGES = {
  bad_request: ["Something in the request is not right.", "هناك خطأ في الطلب."],
  signed_out: ["Please sign in again.", "سجّل الدخول من جديد."],
  forbidden: ["You do not have access to this.", "لا تملك صلاحية الوصول."],
  not_found: ["We could not find that.", "لم نجد ما تبحث عنه."],
  blocked: ["This account is blocked. Contact support.", "هذا الحساب محظور. تواصل مع الدعم."],
  too_many: ["Too many tries. Wait a little and try again.", "محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا."],
  busy: ["We are very busy right now. Try again in a moment.", "الضغط كبير الآن. حاول بعد لحظات."],
  maintenance: ["The app is being updated. Please come back soon.", "التطبيق قيد التحديث. عد إلينا قريبًا."],
  server: ["Something went wrong on our side. Try again.", "حدث خطأ من جهتنا. حاول مجددًا."],
  phone_invalid: ["Check the phone number.", "تأكد من رقم الجوال."],
  phone_country: ["Numbers from this country cannot sign in yet.", "لا يمكن الدخول بأرقام هذه الدولة حاليًا."],
  otp_send_failed: ["We could not send the WhatsApp code. Try again.", "تعذّر إرسال رمز واتساب. حاول مجددًا."],
  otp_not_set_up: ["Sign-in codes are not set up yet.", "لم يتم إعداد رموز الدخول بعد."],
  otp_wrong: ["That code is not right.", "الرمز غير صحيح."],
  otp_expired: ["That code has expired. Ask for a new one.", "انتهت صلاحية الرمز. اطلب رمزًا جديدًا."],
  login_wrong: ["Wrong email or password.", "البريد أو كلمة المرور غير صحيحة."],
  password_wrong: ["Your current password is not right.", "كلمة المرور الحالية غير صحيحة."],
  sold_out: ["It has sold out.", "نفد العرض."],
  not_enough: ["There are not that many left.", "الكمية المتبقية أقل من ذلك."],
  offer_closed: ["This offer is no longer on sale.", "لم يعد هذا العرض متاحًا."],
  own_shop: ["You cannot buy from your own shop.", "لا يمكنك الشراء من محلك."],
  hold_expired: ["The time to pay ran out. Start again.", "انتهى وقت الدفع. ابدأ من جديد."],
  too_many_holds: ["Finish or cancel your other orders first.", "أكمل طلباتك الأخرى أو ألغها أولًا."],
  payment_failed: ["The payment did not go through.", "لم تكتمل عملية الدفع."],
  payment_unavailable: ["Payments are not set up yet.", "لم يتم إعداد الدفع بعد."],
  pay_method: ["That way to pay is not available.", "طريقة الدفع هذه غير متاحة."],
  wrong_status: ["This cannot be done at this stage.", "لا يمكن تنفيذ ذلك في هذه المرحلة."],
  code_wrong: ["No order waiting with that code.", "لا يوجد طلب بانتظار الاستلام بهذا الرمز."],
  already_rated: ["You have already rated this order.", "قيّمت هذا الطلب من قبل."],
  already_reported: ["We already have your complaint for this order.", "وصلتنا شكواك عن هذا الطلب."],
  complaint_late: ["The time to report a problem has passed.", "انتهت مهلة الإبلاغ عن مشكلة."],
  shop_exists: ["You already have a shop.", "لديك محل مسجل بالفعل."],
  shop_not_ready: ["Your shop is not active yet.", "محلك غير مفعّل بعد."],
  iban_invalid: ["Check the IBAN.", "تأكد من رقم الآيبان."],
  price_order: ["The last price must be below the first, and both below the usual price.", "يجب أن يكون آخر سعر أقل من أول سعر، وكلاهما أقل من السعر المعتاد."],
  time_order: ["Check the times. Pickup must end after the last price step, and before the food must be eaten.", "تأكد من الأوقات. يجب أن ينتهي الاستلام بعد آخر درجة وقبل موعد الأكل."],
  staff_exists: ["That number is already on a team.", "هذا الرقم مضاف إلى فريق بالفعل."],
  nothing_to_repeat: ["There is no earlier offer to repeat.", "لا يوجد عرض سابق لتكراره."],
  file_type: ["Use a JPG, PNG or WebP photo up to 5 MB.", "استخدم صورة JPG أو PNG أو WebP حتى 5 م.ب."],
  email_taken: ["That email is already in use.", "هذا البريد مستخدم بالفعل."],
  last_super: ["There must be at least one active super admin.", "يجب أن يبقى مشرف عام واحد مفعّل على الأقل."],
  area_in_use: ["Shops use this area. Turn it off instead.", "توجد محلات في هذه المنطقة. أوقفها بدلًا من حذفها."],
  not_reviewed: ["Mark the licence and IBAN as checked first.", "أكّد التحقق من الرخصة والآيبان أولًا."],
  no_devices: ["This person has not turned on notifications on any phone.", "لم يفعّل هذا الشخص الإشعارات على أي جوال."],
  push_off: ["Push notifications are not set up yet.", "لم يتم إعداد الإشعارات بعد."],
  push_key: ["That key file is not right.", "ملف المفتاح غير صحيح."],
  payout_blocked: ["Close the open complaint before this payout.", "أغلق الشكوى المفتوحة قبل هذا التحويل."],
} satisfies Record<string, [string, string]>;

export type ErrorCode = keyof typeof MESSAGES;
export const messageFor = (code: ErrorCode, lang: Lang) => MESSAGES[code][lang === "ar" ? 1 : 0];

export class AppError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode, readonly extra: { retryAfter?: number; details?: unknown } = {}) {
    super(code);
  }
}
export const fail = (status: number, code: ErrorCode, extra?: { retryAfter?: number; details?: unknown }): never => {
  throw new AppError(status, code, extra);
};
