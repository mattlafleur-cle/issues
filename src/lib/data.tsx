"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { localDate } from "@/domain/dates";
import type { AdvisorNote, Id } from "@/domain/types";
import { createIdbAdapter } from "@/storage/idb";
import { createRepository, type TeamRepository, type Workspace } from "@/storage/repository";

const listeners = new Set<() => void>();
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("maple-creek-ids") : null;
channel?.addEventListener("message", () => listeners.forEach((l) => l()));

/** The app's single repository. Changes reach every open tab. */
export const repository = createRepository(createIdbAdapter(), {
  onChange: () => {
    listeners.forEach((l) => l());
    channel?.postMessage("changed");
  },
});

/** Loads data and reloads after any change. Never returns data loaded for a different key. */
export function useLive<T>(key: string, load: () => Promise<T>): { data: T | null; error: Error | null } {
  const [state, setState] = useState<{ key: string; data: T | null; error: Error | null }>({ key, data: null, error: null });
  useEffect(() => {
    let active = true;
    let latest = 0;
    const refresh = () => {
      const turn = ++latest;
      load().then(
        (data) => active && turn === latest && setState({ key, data, error: null }),
        (error: Error) => active && turn === latest && setState((s) => ({ key, data: s.key === key ? s.data : null, error })),
      );
    };
    listeners.add(refresh);
    refresh();
    return () => {
      active = false;
      listeners.delete(refresh);
    };
  }, [key, load]);
  return state.key === key ? state : { data: null, error: null };
}

// A single one-second tick shared by every clock on screen.
let current = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const ticks = new Set<() => void>();
const tick = () => {
  current = Date.now();
  ticks.forEach((t) => t());
};
function subscribeTick(listener: () => void) {
  ticks.add(listener);
  if (ticks.size === 1) {
    timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    ticks.delete(listener);
    if (ticks.size === 0) {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    }
  };
}
const readTick = () => {
  if (Math.abs(Date.now() - current) >= 1000) current = Date.now();
  return current;
};
export const useNow = () => useSyncExternalStore(subscribeTick, readTick, () => 0);

const NO_NOTES: AdvisorNote[] = [];
/** Advisor-only notes, loaded on their own so shared views never carry them. Null while loading. */
export function useAdvisorNotes(sessionId: Id | undefined): AdvisorNote[] | null {
  const { repo } = useWorkspace();
  const load = useCallback(async () => (sessionId ? repo.advisorNotes(sessionId) : NO_NOTES), [repo, sessionId]);
  return useLive(`notes/${sessionId}`, load).data;
}

/** Raw submissions, loaded on their own for the same reason. Null while loading. */
export function useInbox() {
  const { repo } = useWorkspace();
  const load = useCallback(() => repo.inbox(), [repo]);
  return useLive(`inbox/${repo.clientId}/${repo.teamId}`, load).data;
}

interface WorkspaceContextValue {
  w: Workspace;
  repo: TeamRepository;
  nameOf: (id: Id | null | undefined) => string;
  base: string;
}
const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace needs a WorkspaceProvider.");
  return value;
}
export function useToday(): string {
  const { w } = useWorkspace();
  return localDate(useNow(), w.team.settings.timeZone);
}

export function WorkspaceProvider(props: {
  clientId: Id;
  teamId: Id;
  loading: ReactNode;
  failed: (error: Error) => ReactNode;
  children: ReactNode;
}) {
  const { clientId, teamId } = props;
  const repo = useMemo(() => repository.team(clientId, teamId), [clientId, teamId]);
  const load = useCallback(() => repo.load(), [repo]);
  const { data, error } = useLive(`${clientId}/${teamId}`, load);
  const value = useMemo(
    () =>
      data && {
        w: data,
        repo,
        base: `/t/${clientId}/${teamId}`,
        nameOf: (id: Id | null | undefined) => data.people.find((p) => p.id === id)?.name ?? "",
      },
    [data, repo, clientId, teamId],
  );
  if (value) return <WorkspaceContext.Provider value={value}>{props.children}</WorkspaceContext.Provider>;
  return error ? props.failed(error) : props.loading;
}
