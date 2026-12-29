import { ALLERGENS, CATEGORIES, type Allergen, type Category, type OfferCard } from "@daraj/shared";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../src/app-state";
import { Btn, C, Chip, Chips, Field, Header, Row, Screen, T, useData } from "../src/ui";

const PRICES = [[0, 3000], [3000, 5000], [5000, null]] as const;
const TIMES = [["pickupBefore", "20:30"], ["pickupAfter", "21:00"], ["pickupAfter", "22:00"]] as const;
const SORT = ["near", "price", "drop"] as const;
const flip = <X,>(l: X[], x: X) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
export default function Search() {
  const { t, money, lang } = useApp();
  const r = useRouter();
  const [q, setQ] = useState("");
  const [late, setLate] = useState("");
  const [veg, setVeg] = useState<boolean | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [price, setPrice] = useState<number | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [avoid, setAvoid] = useState<Allergen[]>([]);
  const [sort, setSort] = useState<(typeof SORT)[number]>("near");
  useEffect(() => { const i = setTimeout(() => setLate(q.trim()), 350); return () => clearTimeout(i); }, [q]);
  const path = useMemo(() => {
    const p: [string, string][] = [["sort", sort]];
    if (late) p.push(["q", late]);
    if (veg !== null) p.push(["veg", String(veg)]);
    if (cats.length) p.push(["categories", cats.join(",")]);
    if (avoid.length) p.push(["avoid", avoid.join(",")]);
    if (price !== null) { const [a, b] = PRICES[price]!; if (a) p.push(["minPrice", String(a)]); if (b) p.push(["maxPrice", String(b)]); }
    if (time !== null) p.push([TIMES[time]![0], TIMES[time]![1]]);
    return p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  }, [late, veg, cats, avoid, price, time, sort]);
  const found = useData<OfferCard[]>(`/offers?${path}`);
  const clock = (hm: string) => { const [h = 0, m] = hm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${lang === "ar" ? "م" : "pm"}`; };
  const Head = ({ children }: { children: string }) => <T s={16} w={600} heading style={{ marginBottom: -6 }}>{children}</T>;
  const n = found.data?.length;
  return (
    <Screen footer={<Row gap={10}><Btn flex={1} kind="outline" label={t.clear} onPress={() => { setQ(""); setVeg(null); setCats([]); setPrice(null); setTime(null); setAvoid([]); setSort("near"); }} /><Btn flex={2} label={n === undefined ? t.loading : t.seeN(n)} disabled={!n} onPress={() => r.push({ pathname: "/results", params: { q: path } })} /></Row>}>
      <Header title={t.search} />
      <Field autoFocus label={t.foodOrShop} placeholder={t.searchHint} value={q} onChangeText={setQ} returnKeyType="search" maxLength={60} onSubmitEditing={() => n && r.push({ pathname: "/results", params: { q: path } })} />
      {n === 0 ? <T c={C.muted}>{t.noMatch}</T> : found.error ? <T c={C.red}>{found.error.message}</T> : null}
      <Head>{t.food}</Head><Chips><Chip label={t.veg} on={veg === true} onPress={() => setVeg(veg === true ? null : true)} /><Chip label={t.meat} on={veg === false} onPress={() => setVeg(veg === false ? null : false)} />{CATEGORIES.map((c) => <Chip key={c} label={t.category[c]} on={cats.includes(c)} onPress={() => setCats(flip(cats, c))} />)}</Chips>
      <Head>{t.priceNow}</Head><Chips>{PRICES.map(([a, b], i) => <Chip key={a} label={b === null ? t.over(money(a)) : !a ? t.under(money(b)) : t.between(money(a), money(b))} on={price === i} onPress={() => setPrice(price === i ? null : i)} />)}</Chips>
      <Head>{t.whenPickup}</Head><Chips>{TIMES.map(([k, v], i) => <Chip key={v} label={k === "pickupBefore" ? t.before(clock(v)) : t.after(clock(v))} on={time === i} onPress={() => setTime(time === i ? null : i)} />)}</Chips>
      <Head>{t.avoid}</Head><Chips>{ALLERGENS.map((a) => <Chip key={a} label={t.allergen[a]} on={avoid.includes(a)} onPress={() => setAvoid(flip(avoid, a))} />)}</Chips>
      <Head>{t.sortBy}</Head><Chips>{SORT.map((s) => <Chip key={s} label={{ near: t.sortNear, price: t.sortPrice, drop: t.sortDrop }[s]} on={sort === s} onPress={() => setSort(s)} />)}</Chips>
    </Screen>
  );
}
