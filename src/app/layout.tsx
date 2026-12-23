import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppGate } from "@/components/app-gate";
import "./globals.css";

export const metadata: Metadata = {
  title: "Maple Creek Advisors | IDS",
  description: "A local prototype for facilitating Identify, Discuss, Solve sessions.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppGate>{children}</AppGate>
      </body>
    </html>
  );
}
