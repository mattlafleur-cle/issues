"use client";

import { useSyncExternalStore } from "react";
import { RuleError, ScopeError } from "@/domain/errors";

export type SaveState = "saved" | "saving" | "error";

interface Pending {
  run: () => Promise<unknown>;
  timer: ReturnType<typeof setTimeout> | null;
}

/*
 * One queue for every autosaved field. Each entry closes over the scoped repository it
 * was typed into, so a late save can only reach the team it came from.
 */
const pending = new Map<string, Pending>();
const held = new Map<string, { value: unknown; base: unknown }>();
const running = new Set<Promise<void>>();
const failed = new Set<string>();
let explicit = 0;
let version = 0;
const listeners = new Set<() => void>();

const emit = () => {
  version++;
  listeners.forEach((l) => l());
};
const state = (): SaveState => (failed.size ? "error" : pending.size || running.size || explicit ? "saving" : "saved");

function execute(key: string): Promise<void> {
  const entry = pending.get(key);
  if (!entry) return Promise.resolve();
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  const job = (async () => {
    try {
      await entry.run();
      failed.delete(key);
      if (pending.get(key) === entry) {
        pending.delete(key);
        const kept = held.get(key);
        // The screen reloads shortly after a save. Hold the text until it has.
        setTimeout(() => held.get(key) === kept && !pending.has(key) && held.delete(key), 3000);
      }
    } catch (error) {
      // A rule can only refuse. Retrying it would never succeed.
      if (error instanceof RuleError || error instanceof ScopeError) {
        pending.delete(key);
        held.delete(key);
        failed.delete(key);
        announce(error.message, "alert");
      } else if (pending.get(key) === entry) failed.add(key);
    }
  })();
  running.add(job);
  emit();
  return job.finally(() => {
    running.delete(job);
    emit();
  });
}

export const saves = {
  schedule<T>(key: string, value: T, base: T, run: () => Promise<unknown>, delay = 350) {
    const before = pending.get(key);
    if (before?.timer) clearTimeout(before.timer);
    pending.set(key, { run, timer: setTimeout(() => void execute(key), delay) });
    held.set(key, { value, base });
    emit();
  },
  /** Text typed but not yet visible in the loaded data, so moving a field cannot lose it. */
  latest<T>(key: string, stored: T): T {
    const h = held.get(key);
    return h && JSON.stringify(h.base) === JSON.stringify(stored) ? (h.value as T) : stored;
  },
  /** Saves everything now. Resolves false if something could not be saved. */
  async flush(): Promise<boolean> {
    await Promise.all([...running]);
    await Promise.all([...pending.keys()].map(execute));
    return failed.size === 0;
  },
  /** Runs a button's change with the same visible status. Returns undefined if it failed. */
  async perform<T>(fn: () => Promise<T>): Promise<T | undefined> {
    explicit++;
    emit();
    try {
      return await fn();
    } catch (error) {
      const known = error instanceof RuleError || error instanceof ScopeError;
      announce(known ? error.message : "That change was not saved. Nothing was altered. Please try again.", "alert");
      return undefined;
    } finally {
      explicit--;
      emit();
    }
  },
  hasUnsaved: () => pending.size > 0,
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useSaveState = () => useSyncExternalStore(subscribe, state, () => "saved" as const);

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => void saves.flush());
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void saves.flush());
  window.addEventListener("beforeunload", (event) => {
    if (!saves.hasUnsaved()) return;
    void saves.flush();
    event.preventDefault();
  });
}

// Short messages, read out by screen readers.

export interface Notice {
  id: number;
  text: string;
  tone: "status" | "alert";
}
let notice: Notice | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export function announce(text: string, tone: Notice["tone"] = "status") {
  notice = { id: ++version, text, tone };
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(dismissNotice, tone === "alert" ? 9000 : 4000);
  emit();
}
export function dismissNotice() {
  notice = null;
  emit();
}
export const useNotice = () => useSyncExternalStore(subscribe, () => notice, () => null);
