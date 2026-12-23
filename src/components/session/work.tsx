"use client";

import { CornerDownRight, Lightbulb, Split } from "lucide-react";
import { useState } from "react";
import { DraftText } from "@/components/draft-text";
import { useQuickAdd } from "@/components/quick-add";
import { Button } from "@/components/ui/button";
import type { AudienceView } from "@/domain/projection";
import { NEEDS, type SessionIssue, type StageDefinition, type StageKey } from "@/domain/types";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import type { LiveProps } from "./context";
import { Solve } from "./solve";

type Props = LiveProps & { work: SessionIssue; current: NonNullable<AudienceView["current"]> };

export function Work(props: Props) {
  const { session, view, work, current, present } = props;
  const { repo } = useWorkspace();
  const quickAdd = useQuickAdd();
  const { stages, terms } = session.content;
  const stage = stages.find((s) => s.key === work.stage)!;
  const go = (key: StageKey) => void saves.perform(() => repo.setStage(session.id, work.issueId, key));
  const following = stages[stages.indexOf(stage) + 1];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {present && view.priorities.length > 1 && (
        <ol className="flex flex-wrap gap-2 text-sm" aria-label="Priorities">
          {view.priorities.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={p.finished || p.id === current.id}
                onClick={() => void saves.perform(() => repo.focusIssue(session.id, p.id))}
                className={cn("min-h-9 rounded-lg px-3 text-left", p.id === current.id ? "bg-brand text-white" : "bg-card", p.finished && "text-muted line-through")}
              >
                {p.rank}. {p.title}
              </button>
            </li>
          ))}
        </ol>
      )}

      <div>
        <p data-testid="original" className={cn("text-[15px] text-muted", present && "text-xl")}>
          First raised as &quot;{current.title}&quot;{current.raisedBy && ` by ${current.raisedBy}`}
        </p>
        <h1 tabIndex={-1} data-phase-heading className="sr-only">Working on: {current.title}</h1>
        <label htmlFor="real-issue" className={cn("mt-2 block font-semibold text-brand", present && "text-xl")}>{terms.realIssue}</label>
        <DraftText
          id="real-issue"
          key={`real:${work.id}`}
          saveKey={`real:${work.id}`}
          value={current.realIssue}
          onSave={(realIssue) => repo.saveWork(session.id, work.issueId, { realIssue })}
          rows={1}
          placeholder="Say it in one sentence"
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          className={cn("mt-1 min-h-14 border-0 border-b-2 border-brand bg-transparent px-0 font-statement text-3xl leading-snug rounded-none", present && "text-5xl leading-tight")}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Stage" className="flex flex-1 rounded-xl border border-field bg-card p-1">
          {stages.map((s, n) => (
            <button
              key={s.key}
              type="button"
              aria-current={s.key === stage.key ? "step" : undefined}
              onClick={() => go(s.key)}
              className={cn("min-h-11 flex-1 rounded-lg px-2 font-semibold aria-[current=step]:bg-brand aria-[current=step]:text-white sm:text-lg", present && "min-h-14 sm:text-2xl")}
            >
              <span className="mr-1.5 font-normal opacity-80">{n + 1}</span>
              {s.label}
            </button>
          ))}
        </div>
        <Button data-quick-add size={present ? "lg" : "md"} aria-keyshortcuts="t" title="Capture a side topic (press T)" onClick={() => quickAdd({ kind: "tangent", from: work.issueId, sessionId: session.id })}>
          <CornerDownRight /> {terms.tangent}
        </Button>
      </div>

      <section aria-label={stage.label} className={cn("space-y-4", present && "text-xl")}>
        <div>
          <h2 className={cn("text-xl font-semibold", present && "text-3xl")}>{stage.question}</h2>
          {stage.guidance && <p className="mt-1 text-muted">{stage.guidance}</p>}
        </div>
        <PromptCard key={stage.key} stage={stage} present={present} />

        {stage.key === "identify" && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <fieldset>
              <legend className="mb-2 font-medium">What does {current.raisedBy || "the person who raised it"} need from the group? <span className="font-normal text-muted">(optional)</span></legend>
              <div className="flex flex-wrap gap-2">
                {NEEDS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={current.need === n}
                    onClick={() => void saves.perform(() => repo.saveWork(session.id, work.issueId, { need: current.need === n ? "" : n }))}
                    className="min-h-11 rounded-full border border-field bg-card px-4 aria-pressed:border-brand aria-pressed:bg-soft aria-pressed:font-medium"
                  >
                    {n}
                  </button>
                ))}
              </div>
            </fieldset>
            <Button data-quick-add variant="ghost" onClick={() => quickAdd({ kind: "split", from: work.issueId, sessionId: session.id })}>
              <Split /> Split off a second issue
            </Button>
          </div>
        )}

        {stage.key === "discuss" && (
          <div>
            <label htmlFor="shared-notes" className="mb-1 block font-medium">Shared notes</label>
            <DraftText
              id="shared-notes"
              key={`notes:${work.id}`}
              saveKey={`notes:${work.id}`}
              value={current.sharedNotes}
              onSave={(sharedNotes) => repo.saveWork(session.id, work.issueId, { sharedNotes })}
              placeholder="Facts, disagreement, options, unknowns"
              className={cn("min-h-44", present && "text-2xl")}
            />
          </div>
        )}

        {stage.key === "solve" && <Solve key={work.draft.commitId} {...props} work={work} />}

        {following && (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" onClick={() => go(following.key)}>Move to {following.label}</Button>
          </div>
        )}
      </section>
    </div>
  );
}

function PromptCard({ stage, present }: { stage: StageDefinition; present: boolean }) {
  const [n, setN] = useState(-1);
  if (stage.prompts.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {n >= 0 && <p aria-live="polite" className={cn("rounded-lg bg-soft px-4 py-2 font-statement text-xl", present && "text-3xl")}>{stage.prompts[n]}</p>}
      <Button variant="ghost" size="sm" className={n < 0 ? "-ml-3" : ""} onClick={() => setN((n + 1) % stage.prompts.length)}>
        <Lightbulb /> {n < 0 ? "Offer a prompt" : "Another prompt"}
      </Button>
      {n >= 0 && <Button variant="ghost" size="sm" onClick={() => setN(-1)}>Hide</Button>}
    </div>
  );
}
