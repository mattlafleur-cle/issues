"use client";

import { Check, CircleAlert, LoaderCircle, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { repository } from "@/lib/data";
import { announce, dismissNotice, saves, useNotice, useSaveState } from "@/lib/saves";
import { Button } from "./ui/button";

/** Prepares browser storage before anything reads from it. */
export function AppGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"wait" | "ready" | "failed">("wait");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    repository.prepare().then(
      () => active && setStatus("ready"),
      () => active && setStatus("failed"),
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  if (status === "wait") return <p className="p-10 text-muted">Opening your workspace...</p>;
  if (status === "failed")
    return (
      <main className="mx-auto max-w-lg space-y-4 p-10">
        <h1 className="text-2xl font-semibold">This browser is not letting the app store anything</h1>
        <p>
          Meetings are kept in this browser&apos;s own storage. Private windows, a full disk or a strict browser policy can
          block it. Try a regular window.
        </p>
        <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </main>
    );
  return (
    <>
      {children}
      <Notices />
    </>
  );
}

function Notices() {
  const notice = useNotice();
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
      <div role={notice?.tone === "alert" ? "alert" : "status"} aria-live="polite">
        {notice && (
          <div
            key={notice.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-lg px-4 py-2.5 shadow-lg ${notice.tone === "alert" ? "bg-alert text-white" : "bg-ink text-white"}`}
          >
            {notice.text}
            <button type="button" aria-label="Dismiss" onClick={dismissNotice} className="rounded p-1 hover:bg-white/15">
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function SaveStatus() {
  const state = useSaveState();
  if (state === "error")
    return (
      <span className="flex items-center gap-2 text-sm font-medium text-alert" role="alert">
        <CircleAlert className="size-4" /> Not saved
        <Button size="sm" variant="danger" onClick={() => void saves.flush()}>
          Retry
        </Button>
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 text-sm text-muted" data-testid="save-state">
      {state === "saving" ? <LoaderCircle className="size-4 animate-spin" /> : <Check className="size-4" />}
      {state === "saving" ? "Saving" : "Saved"}
    </span>
  );
}

/** Saves pending text, then moves. Stays put if the text could not be saved. */
export function useGo() {
  const router = useRouter();
  return async (href: string, before?: () => Promise<unknown>) => {
    if (!(await saves.flush())) {
      announce("Some text is not saved yet. Choose Retry before leaving this screen.", "alert");
      return;
    }
    await before?.();
    router.push(href);
  };
}

export function GoLink({ href, before, onClick, ...props }: ComponentProps<typeof Link> & { href: string; before?: () => Promise<unknown> }) {
  const go = useGo();
  return (
    <Link
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        if (!before && !saves.hasUnsaved()) return;
        event.preventDefault();
        void go(href, before);
      }}
      {...props}
    />
  );
}
