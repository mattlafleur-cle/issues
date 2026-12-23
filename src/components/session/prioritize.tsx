"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/field";
import { useQuickAdd } from "@/components/quick-add";
import { assignRank } from "@/domain/rules";
import type { Id } from "@/domain/types";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import type { LiveProps } from "./context";

export function Prioritize({ session, view, present }: LiveProps) {
  const { repo } = useWorkspace();
  const quickAdd = useQuickAdd();
  const [dragged, setDragged] = useState<Id | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const { question, optionalPrompt } = session.content.prioritize;
  const setRank = (issueId: Id, rank: 1 | 2 | 3) =>
    void saves.perform(() => repo.setPriorities(session.id, assignRank(session.priorities, issueId, rank)));
  const next = view.priorities.find((p) => !p.finished);
  const allDone = view.priorities.length > 0 && !next;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        {session.round > 1 && <p className="mb-1 font-medium text-brand">Round {session.round}</p>}
        <h1 tabIndex={-1} data-phase-heading className={cn("font-statement text-3xl leading-tight text-balance", present && "text-5xl")}>{question}</h1>
        {optionalPrompt &&
          (showPrompt ? (
            <p className={cn("mt-3 text-lg text-muted", present && "text-2xl")}>{optionalPrompt}</p>
          ) : (
            <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => setShowPrompt(true)}>Show another way to ask</Button>
          ))}
      </div>

      <ol className="grid gap-3 md:grid-cols-3" aria-label="Priorities">
        {([1, 2, 3] as const).map((rank) => {
          const chosen = view.priorities.find((p) => p.rank === rank);
          return (
            <li
              key={rank}
              onDragOver={(e) => dragged && e.preventDefault()}
              onDrop={() => dragged && session.priorities[rank - 1] !== dragged && setRank(dragged, rank)}
              className={cn("flex min-h-24 gap-3 rounded-xl border-2 border-dashed border-field p-3", chosen && "border-solid border-brand bg-card", dragged && "bg-soft")}
            >
              <span className="font-statement text-4xl leading-none text-brand">{rank}</span>
              {chosen ? (
                <div className="min-w-0 flex-1">
                  <p className={cn("font-medium", present && "text-xl")}>{chosen.title}</p>
                  {chosen.finished ? (
                    <p className="flex items-center gap-1 text-sm text-brand"><Check className="size-4" /> Finished</p>
                  ) : (
                    <button type="button" className="mt-1 min-h-8 text-sm text-muted underline underline-offset-4" onClick={() => setRank(chosen.id, rank)}>
                      Clear<span className="sr-only"> priority {rank}</span>
                    </button>
                  )}
                </div>
              ) : (
                <p className="self-center text-sm text-muted">Not chosen</p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        {next && (
          <Button variant="primary" size="lg" onClick={() => void saves.perform(() => repo.focusIssue(session.id, next.id))}>
            Work on number {next.rank}
          </Button>
        )}
        {allDone && (
          <Button variant="primary" size="lg" onClick={() => void saves.perform(() => repo.setPhase(session.id, "prioritize", true))}>
            Choose another round
          </Button>
        )}
        {!next && !allDone && <p className="text-muted">Give at least one issue a rank to begin. One is enough.</p>}
      </div>

      {view.candidates.length === 0 ? (
        <Empty title="Nothing on the list yet">
          <Button variant="primary" data-quick-add onClick={() => quickAdd({ kind: "issue", sessionId: session.id })}>Add the first issue</Button>
        </Empty>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card" aria-label="Open issues">
          {view.candidates.map((issue) => {
            const rank = session.priorities.indexOf(issue.id) + 1;
            return (
              <li
                key={issue.id}
                draggable
                onDragStart={(e) => {
                  setDragged(issue.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDragged(null)}
                onKeyDown={(e) => {
                  if (["1", "2", "3"].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) setRank(issue.id, Number(e.key) as 1 | 2 | 3);
                }}
                className={cn("flex items-center gap-3 px-4 py-2", rank > 0 && "bg-soft/60")}
              >
                <p className={cn("min-w-0 flex-1", present && "text-xl")}>
                  {issue.title} {issue.raisedBy && <span className="text-sm text-muted">{issue.raisedBy}</span>}
                </p>
                <div role="group" aria-label={`Rank ${issue.title}`} className="flex gap-1">
                  {([1, 2, 3] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={rank === r}
                      aria-label={`Priority ${r}`}
                      onClick={() => setRank(issue.id, r)}
                      className="size-10 rounded-lg border border-field bg-card font-medium hover:bg-soft aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white"
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
