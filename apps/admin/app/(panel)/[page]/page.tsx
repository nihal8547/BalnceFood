import { notFound } from "next/navigation";
import { Admins, Areas, Audit, Password, Push, Settings, Whatsapp } from "../../../src/super";
import { Complaints, Customers, Offers, Orders, Payouts, Shops, Today } from "../../../src/work";

const PAGES: Record<string, () => React.ReactNode> = { today: Today, shops: Shops, offers: Offers, orders: Orders, complaints: Complaints, payouts: Payouts, customers: Customers, whatsapp: Whatsapp, push: Push, settings: Settings, areas: Areas, admins: Admins, audit: Audit, password: Password };
export default async function Page({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const View = Object.hasOwn(PAGES, page) ? PAGES[page] : undefined;
  if (!View) notFound();
  return <View />;
}
