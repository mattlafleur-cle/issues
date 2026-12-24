"use client";

import { ACTION_GOAL, completion } from "@/domain/rules";
import { useToday, useWorkspace } from "@/lib/data";

/** Last week's follow-through against the goal, with four weeks for context. */
export function CompletionRate() {
  const { w } = useWorkspace();
  const today = useToday();
  const week = completion(w.actions, today);
  const month = completion(w.actions, today, 28);
  if (month.total === 0) return null;
  const rate = week.total ? week.done / week.total : 0;
  const percent = (c: { done: number; total: number }) => `${Math.floor((c.done / c.total) * 100)}%`;
  return (
    <section aria-label="Actions done" className="rounded-xl border border-line bg-card px-4 py-3">
      {week.total ? (
        <>
          <p>
            <strong className="text-xl">{percent(week)}</strong> done: {week.done} of {week.total} {week.total === 1 ? "action" : "actions"} due in the past 7 days
          </p>
          <div aria-hidden className="relative my-2 h-2 rounded-full bg-ink/10">
            <div className={`h-2 rounded-full ${rate >= ACTION_GOAL ? "bg-brand" : "bg-warn"}`} style={{ width: `${rate * 100}%` }} />
            <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: `${ACTION_GOAL * 100}%` }} />
          </div>
        </>
      ) : (
        <p>No actions came due in the past 7 days.</p>
      )}
      <p className="text-sm text-muted">
        Goal {ACTION_GOAL * 100}%. Past 4 weeks: {month.done} of {month.total} ({percent(month)}).
      </p>
    </section>
  );
}
