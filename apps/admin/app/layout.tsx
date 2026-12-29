import "@fontsource-variable/rubik/wght.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Provider } from "../src/state";
import "./globals.css";

export const metadata: Metadata = { title: "Daraj admin", icons: { icon: "/icon.svg" } };
export default async function Root({ children }: { children: ReactNode }) {
  const lang = (await cookies()).get("lang")?.value === "ar" ? "ar" : "en";
  return <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}><body><Provider first={lang}>{children}</Provider></body></html>;
}
