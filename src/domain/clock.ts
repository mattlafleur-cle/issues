import type { Id, Ms, SessionClock, StageKey, StageTimes } from "./types";

/*
 * One running interval drives every displayed time. Each change first closes the
 * interval into the totals, then opens a new one, so nothing is lost or counted twice.
 */

const noTime = (): StageTimes => ({ identify: 0, discuss: 0, solve: 0 });

export function newClock(durationMin: number, now: Ms): SessionClock {
  return { durationMs: durationMin * 60_000, accumulatedMs: 0, runningSince: now, focus: null, spent: {} };
}

const openInterval = (c: SessionClock, now: Ms) =>
  c.runningSince === null ? 0 : Math.max(0, now - c.runningSince);

function settle(c: SessionClock, now: Ms): SessionClock {
  const delta = openInterval(c, now);
  if (c.runningSince === null || delta === 0) return c;
  const spent = { ...c.spent };
  if (c.focus) {
    const before = spent[c.focus.issueId] ?? noTime();
    spent[c.focus.issueId] = { ...before, [c.focus.stage]: before[c.focus.stage] + delta };
  }
  return { ...c, spent, accumulatedMs: c.accumulatedMs + delta, runningSince: now };
}

export function pauseClock(c: SessionClock, now: Ms): SessionClock {
  return c.runningSince === null ? c : { ...settle(c, now), runningSince: null };
}

export function resumeClock(c: SessionClock, now: Ms): SessionClock {
  return c.runningSince === null ? { ...c, runningSince: now } : c;
}

export function focusClock(c: SessionClock, focus: { issueId: Id; stage: StageKey } | null, now: Ms): SessionClock {
  if (c.focus?.issueId === focus?.issueId && c.focus?.stage === focus?.stage) return c;
  return { ...settle(c, now), focus };
}

export function addTime(c: SessionClock, minutes: number): SessionClock {
  return { ...c, durationMs: Math.max(0, c.durationMs + minutes * 60_000) };
}

export function setRemaining(c: SessionClock, minutes: number, now: Ms): SessionClock {
  return { ...c, durationMs: Math.max(0, elapsed(c, now) + minutes * 60_000) };
}

export const isRunning = (c: SessionClock) => c.runningSince !== null;
export const elapsed = (c: SessionClock, now: Ms): Ms => c.accumulatedMs + openInterval(c, now);
/** Negative once the session is in overtime. */
export const remaining = (c: SessionClock, now: Ms): Ms => c.durationMs - elapsed(c, now);

export function stageElapsed(c: SessionClock, issueId: Id, stage: StageKey, now: Ms): Ms {
  const live = c.focus?.issueId === issueId && c.focus.stage === stage ? openInterval(c, now) : 0;
  return (c.spent[issueId]?.[stage] ?? 0) + live;
}

export function issueElapsed(c: SessionClock, issueId: Id, now: Ms): Ms {
  return (["identify", "discuss", "solve"] as const).reduce((sum, s) => sum + stageElapsed(c, issueId, s, now), 0);
}

export function clockState(c: SessionClock, now: Ms, warningMin: number): "normal" | "warning" | "overtime" {
  const left = remaining(c, now);
  if (left <= 0) return "overtime";
  return left <= warningMin * 60_000 ? "warning" : "normal";
}

export function formatDuration(ms: Ms): string {
  const total = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Countdown text. Rounds up while time remains so a fresh 55 minutes reads 55:00. */
export function formatRemaining(ms: Ms): string {
  return ms > 0 ? formatDuration(Math.ceil(ms / 1000) * 1000) : `+${formatDuration(ms)}`;
}
