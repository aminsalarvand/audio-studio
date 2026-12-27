import type { ReactNode } from "react";
import { Barlow_Semi_Condensed } from "next/font/google";
import "./globals.css";

const font = Barlow_Semi_Condensed({ subsets: ["latin"], weight: ["400", "600", "700"] });
export const metadata = { title: "Audio Studio" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={font.className}>{children}</body>
    </html>
  );
}
