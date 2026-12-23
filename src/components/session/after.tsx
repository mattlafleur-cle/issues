"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { relatedIds } from "@/components/related-issues";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/domain/dates";
import type { AudienceIssue } from "@/domain/projection";
import { OUTCOME_LABELS } from "@/domain/rules";
import type { Id } from "@/domain/types";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import type { LiveProps } from "./context";

/** Shown after a confirmation. Every related issue needs its own explicit answer. */
export function AfterDecision({ session, view, present }: LiveProps) {
  const { w, repo, nameOf } = useWorkspace();
  const [asking, setAsking] = useState<Id | null>(null);
  const [left, setLeft] = useState<ReadonlySet<Id>>(new Set());
  const decision = w.decisions.find((d) => d.id === session.lastDecisionId);
  if (!decision) return null;
  const solved = decision.outcome === "solved_decision" || decision.outcome === "solved_actions";
  const actions = w.actions.filter((a) => a.decisionId === decision.id && a.status !== "withdrawn");
  const linked = relatedIds(w.relationships, decision.issueId);
  const others = view.candidates.filter((c) => c.id !== decision.issueId);
  const likely = others.filter((c) => linked.has(c.id));
  const rest = others.filter((c) => !linked.has(c.id));
  const closedToo = w.decisions.filter((d) => d.otherDecisionId === decision.id && !d.withdrawnAt && d.sessionId === session.id);
  const next = view.priorities.find((p) => !p.finished);

  const row = (issue: AudienceIssue) => (
    <li key={issue.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
      <p className="min-w-52 flex-1">{issue.title}</p>
      {asking === issue.id ? (
        <span className="flex flex-wrap gap-2">
          <Button variant="primary" autoFocus onClick={async () => { await saves.perform(() => repo.confirmAlsoResolved(session.id, decision.id, issue.id)); setAsking(null); }}>
            Yes, this is resolved too
          </Button>
          <Button onClick={() => { setAsking(null); setLeft(new Set(left).add(issue.id)); }}>Leave it open</Button>
        </span>
      ) : left.has(issue.id) ? (
        <span className="text-sm text-muted">Staying open <Button size="sm" variant="ghost" aria-label={`Change answer for ${issue.title}`} onClick={() => setAsking(issue.id)}>Change</Button></span>
      ) : (
        <Button size="sm" aria-label={`Also resolved? ${issue.title}`} onClick={() => setAsking(issue.id)}>Also resolved?</Button>
      )}
    </li>
  );

  return (
    <div className={cn("mx-auto max-w-3xl space-y-7", present && "text-xl")}>
      <div className="rounded-xl border-2 border-brand bg-card p-5">
        <h1 tabIndex={-1} data-phase-heading className="flex items-center gap-2 font-semibold text-brand"><Check className="size-5" /> {OUTCOME_LABELS[decision.outcome]}</h1>
        <p className={cn("mt-2 font-statement text-2xl", present && "text-4xl")}>{view.solutions.find((s) => s.id === decision.issueId)?.decision}</p>
        {actions.length > 0 && (
          <ul className="mt-3 space-y-1">
            {actions.map((a) => <li key={a.id}><strong>{nameOf(a.ownerId)}</strong>: {a.description}, by {formatDate(a.dueDate)}</li>)}
          </ul>
        )}
      </div>

      {solved && (others.length > 0 || closedToo.length > 0) && (
        <section aria-labelledby="also">
          <h2 id="also" className="text-xl font-semibold">Does this decision also resolve another issue?</h2>
          <p className="mt-1 text-muted">Nothing closes unless you confirm it.</p>
          {closedToo.map((d) => (
            <p key={d.id} className="mt-2 flex items-center gap-2 text-brand"><Check className="size-4" /> {w.issues.find((i) => i.id === d.issueId)?.title}: also resolved</p>
          ))}
          {likely.length > 0 && <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-card" aria-label="Linked issues">{likely.map(row)}</ul>}
          {rest.length > 0 && (
            <details className="mt-3" open={likely.length === 0 && closedToo.length === 0 && rest.length <= 4}>
              <summary className="min-h-9 font-medium">Check the rest of the list ({rest.length})</summary>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-card">{rest.map(row)}</ul>
            </details>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        {next ? (
          <Button variant="primary" size="lg" onClick={() => void saves.perform(() => repo.focusIssue(session.id, next.id))}>Next: {next.title}</Button>
        ) : (
          others.length > 0 && <Button variant="primary" size="lg" onClick={() => void saves.perform(() => repo.setPhase(session.id, "prioritize", true))}>Choose another round</Button>
        )}
        {next && <Button size="lg" onClick={() => void saves.perform(() => repo.setPhase(session.id, "prioritize"))}>Reconsider priorities</Button>}
        <Button size="lg" variant={next || others.length ? "outline" : "primary"} onClick={() => void saves.perform(() => repo.setPhase(session.id, "wrapup"))}>Finish the session</Button>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void saves.perform(() => repo.reopenInSession(session.id, decision.issueId))}>Correct this outcome</Button>
      </div>
    </div>
  );
}
