import type { MyShop } from "@daraj/shared";
import { useRouter } from "expo-router";
import { api } from "../../../src/api";
import { useApp } from "../../../src/app-state";
import { Badge, Btn, C, Card, Col, Guard, Icon, ltr, NavRow, Row, Screen, T, ToggleRow, useData } from "../../../src/ui";
import { LanguageCard, LogOut } from "../../(tabs)/profile";

export default function ShopMe() {
  const { t, me, fail } = useApp();
  const r = useRouter();
  const q = useData<MyShop>("/my-shop");
  const owner = !!me?.shop?.isOwner;
  const edit = (what: string) => (owner ? () => r.push(`/shop/edit/${what}`) : undefined);
  return (
    <Screen tabs refresh={q.reload}>
      <T s={21} w={700} heading>{t.shop}</T>
      <Guard q={q}>{(s) => <>
        <Row gap={14}><Badge size={64} icon="shop" bg={C.plum} color={C.yellow} /><Col flex gap={2}><T s={20} w={700}>{s.name}</T><Row gap={6}><Icon name="star" size={18} color={C.ink} fill={C.yellow} /><T>{s.rating ? `${s.rating.toFixed(1)} · ${t.ratings(s.ratingCount)}` : t.newShop}</T></Row></Col></Row>
        <Card gap={6}>
          <NavRow icon="clock" title={t.hoursT} sub={s.hoursLabel} onPress={edit("hours")} />
          <NavRow icon="pin" title={t.location} sub={`${s.area} · ${s.address}`} onPress={edit("address")} />
          <NavRow icon="doc" title={t.crLic} sub={s.licenceOk ? t.isChecked : t.notChecked} />
          {owner ? <NavRow icon="wallet" title={t.payout} sub={ltr(s.ibanMasked)} onPress={edit("iban")} /> : null}
          {owner ? <NavRow icon="user" title={t.staff} sub={t.staffN(s.staff.length)} onPress={edit("staff")} /> : null}
          <NavRow icon="help" title={t.helpT} sub={t.helpT2} onPress={() => r.push("/help")} />
        </Card>
        {owner ? <Card><ToggleRow title={t.remind} sub={t.remindText} on={s.remindDaily} onChange={async (on) => { q.setData({ ...s, remindDaily: on }); try { q.setData(await api.patch<MyShop>("/my-shop", { remindDaily: on })); } catch (e) { fail(e); void q.reload(); } }} /></Card> : null}
        <Btn kind="outline" icon="bag" label={t.toCustomer} onPress={() => { if (r.canDismiss()) r.dismissAll(); r.replace(me?.area ? "/home" : "/location"); }} />
        <LanguageCard /><LogOut />
      </>}</Guard>
    </Screen>
  );
}
