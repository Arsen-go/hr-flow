import type { Metadata } from "next";
import "./globals.css";
import { appConfig } from "@/lib/config";

export const metadata: Metadata = {
  title: { default: appConfig.name, template: `%s · ${appConfig.name}` },
  description: appConfig.description,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang={appConfig.locale} data-scroll-behavior="smooth"><body>{children}</body></html>;
}
