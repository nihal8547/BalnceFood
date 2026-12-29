import type { Me } from "@daraj/shared";
/** The first page for this person. */
export function startPage(me: Me | null, langChosen: boolean): string {
  if (!langChosen) return "/language";
  if (!me) return "/welcome";
  if (!me.name) return "/name";
  if (me.shop && !me.shop.isOwner && me.shop.status === "approved") return "/shop/orders";
  if (me.shop?.isOwner && me.shop.status === "approved") return "/shop";
  if (!me.area) return "/location";
  return "/home";
}
