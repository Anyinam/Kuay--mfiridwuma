import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Circular Market Admin Console",
  description: "Protected operations console for Circular Market."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
