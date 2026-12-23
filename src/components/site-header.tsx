"use client";

import type { ReactNode } from "react";
import { GoLink, SaveStatus } from "./app-gate";
import { Badge } from "./ui/field";

export const DemoChip = () => (
  <Badge tone="warn" title="Use fictional information only. Everything is stored in this browser, with no access control.">
    Local demo, fictional data only
  </Badge>
);

export function SiteHeader({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <header className="no-print border-b border-line bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
        <GoLink href="/" className="text-lg font-semibold">
          {label}
        </GoLink>
        <DemoChip />
        <nav className="ml-auto flex items-center gap-5" aria-label="Main">
          <SaveStatus />
          {children}
        </nav>
      </div>
    </header>
  );
}
