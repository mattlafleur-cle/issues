"use client";

import { useParams, usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { GoLink, SaveStatus, useGo } from "@/components/app-gate";
import { QuickAddProvider } from "@/components/quick-add";
import { DemoChip } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { formatRemaining, isRunning, remaining } from "@/domain/clock";
import { cn } from "@/lib/cn";
import { repository, useInbox, useNow, useWorkspace, WorkspaceProvider } from "@/lib/data";

export default function TeamLayout({ children }: { children: ReactNode }) {
  const { clientId, teamId } = useParams<{ clientId: string; teamId: string }>();
  // Opening a team pauses a live session in any other team, however the advisor got here.
  useEffect(() => void repository.pauseOthers(teamId).catch(() => undefined), [teamId]);
  return (
    <WorkspaceProvider
      key={`${clientId}/${teamId}`}
      clientId={clientId}
      teamId={teamId}
      loading={<p className="p-10 text-muted">Opening the workspace...</p>}
      failed={() => (
        <main className="mx-auto max-w-lg space-y-4 p-10">
          <h1 className="text-2xl font-semibold">This workspace is not available</h1>
          <p>It may belong to another client, or the demo may have been reset.</p>
          <GoLink href="/" className="underline">Back to clients</GoLink>
        </main>
      )}
    >
      <Suspense>
        <QuickAddProvider>
          <Shell>{children}</Shell>
        </QuickAddProvider>
      </Suspense>
    </WorkspaceProvider>
  );
}

const TABS = [
  ["inbox", "Inbox"],
  ["issues", "Issues"],
  ["session", "Session"],
  ["actions", "Actions"],
  ["history", "History"],
  ["settings", "Settings"],
] as const;

function Shell({ children }: { children: ReactNode }) {
  const { w, base } = useWorkspace();
  const path = usePathname();
  const presenting = useSearchParams().get("present") === "1" && path === `${base}/session`;
  const go = useGo();
  const waiting = useInbox()?.items.filter((i) => i.status === "waiting").length ?? 0;
  const now = useNow();
  const active = w.sessions.find((s) => s.status === "active");
  const block = w.team.settings.content.terms.block;
  const onSession = path === `${base}/session`;

  return (
    <div className="flex min-h-screen flex-col">
      {!presenting && (
        <header className="no-print border-b border-line bg-card">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 pt-2">
            <GoLink
              href="/"
              before={() => repository.pauseOthers(null)}
              className="py-1 text-sm text-muted underline-offset-4 hover:underline"
              title="Saves your work and pauses the clock"
            >
              Switch client
            </GoLink>
            <p className="text-lg" data-testid="workspace-name">
              <strong className="font-semibold">{w.client.name}</strong>
              <span className="text-muted"> / </span>
              {w.team.name}
            </p>
            <div className="ml-auto flex items-center gap-4">
              <SaveStatus />
              <DemoChip />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-x-1 px-3">
            <nav aria-label="Team" className="flex overflow-x-auto">
              {TABS.map(([slug, label]) => {
                const here = path.startsWith(`${base}/${slug}`);
                return (
                  <GoLink
                    key={slug}
                    href={`${base}/${slug}`}
                    aria-current={here ? "page" : undefined}
                    className={cn("border-b-3 border-transparent px-3 py-2 font-medium whitespace-nowrap text-muted hover:text-ink", here && "border-brand text-ink")}
                  >
                    {label}
                    {slug === "inbox" && waiting > 0 && (
                      <>
                        {" "}
                        <span className="rounded-full bg-soft px-1.5 py-0.5 text-xs text-brand-dark tabular-nums">
                          {waiting}<span className="sr-only"> waiting</span>
                        </span>
                      </>
                    )}
                  </GoLink>
                );
              })}
            </nav>
            {!onSession && !w.team.archivedAt && (
              <Button variant="primary" size="sm" className="mb-1.5 ml-auto" onClick={() => void go(`${base}/session`)}>
                {active ? `Resume ${block}` : `Start ${block}`}
                {active && (
                  <span className="tabular-nums">
                    {isRunning(active.clock) ? "" : "Paused "}
                    {formatRemaining(remaining(active.clock, now))}
                  </span>
                )}
              </Button>
            )}
          </div>
        </header>
      )}
      {children}
    </div>
  );
}
