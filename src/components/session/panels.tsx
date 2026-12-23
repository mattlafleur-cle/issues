"use client";

import { Check, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { AddPerson } from "@/components/add-person";
import { DraftText } from "@/components/draft-text";
import { RelatedIssues } from "@/components/related-issues";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/domain/dates";
import { cn } from "@/lib/cn";
import { useAdvisorNotes, useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import type { LiveProps } from "./context";

function Panel({ side, label, open, onToggle, children }: { side: "left" | "right"; label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const Icon = (side === "left") === open ? ChevronLeft : ChevronRight;
  return (
    <aside
      aria-label={label}
      className={cn("no-print border-line bg-card/60 p-3", side === "left" ? "border-b lg:border-r lg:border-b-0" : "border-t lg:border-t-0 lg:border-l", open ? (side === "left" ? "lg:w-64" : "lg:w-80") : "lg:w-14")}
    >
      <Button size="icon" variant="ghost" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${label.toLowerCase()}`} onClick={onToggle} className={cn(side === "left" && open && "lg:ml-auto lg:flex")}>
        <Icon />
      </Button>
      {open && <div className="space-y-6">{children}</div>}
    </aside>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className="mb-2 text-sm font-semibold">{children}</h2>;

export function ListPanel({ session, view, open, onToggle }: LiveProps & { open: boolean; onToggle: () => void }) {
  const { repo } = useWorkspace();
  const ranked = new Set(view.priorities.map((p) => p.id));
  const rest = view.candidates.filter((c) => !ranked.has(c.id));
  const focus = (id: string) => void saves.perform(() => repo.focusIssue(session.id, id));
  return (
    <Panel side="left" label="Session issues" open={open} onToggle={onToggle}>
      <div>
        <Heading>Priorities</Heading>
        {view.priorities.length === 0 && <p className="text-sm text-muted">None chosen yet.</p>}
        <ol className="space-y-1">
          {view.priorities.map((p) => {
            const here = session.phase === "work" && p.id === session.currentIssueId;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={p.finished || here}
                  aria-current={here ? "true" : undefined}
                  onClick={() => focus(p.id)}
                  className={cn("flex w-full gap-2 rounded-lg px-2 py-2 text-left text-[15px] hover:bg-soft", here && "bg-soft font-medium", p.finished && "text-muted")}
                >
                  <span className="font-statement text-lg leading-5 text-brand">{p.finished ? <Check className="size-4" aria-label="Finished" /> : p.rank}</span>
                  {p.title}
                </button>
              </li>
            );
          })}
        </ol>
        {session.phase === "work" && (
          <Button size="sm" variant="ghost" className="mt-1" onClick={() => void saves.perform(() => repo.setPhase(session.id, "prioritize"))}>Change priorities</Button>
        )}
      </div>
      {view.solutions.length > 0 && (
        <div>
          <Heading>Finished this session</Heading>
          <ul className="space-y-3 text-[15px]">
            {view.solutions.map((s) => (
              <li key={s.id}>
                <p className="font-medium">{s.issue}</p>
                <p className="text-sm">{s.decision}</p>
                <button type="button" className="min-h-8 text-sm text-muted underline underline-offset-4" aria-label={`Correct the outcome of ${s.issue}`} onClick={() => void saves.perform(() => repo.reopenInSession(session.id, s.id))}>Correct</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {session.phase !== "prioritize" && rest.length > 0 && (
        <details>
          <summary className="text-sm font-semibold">Still on the list ({rest.length})</summary>
          <ul className="mt-2 space-y-1.5 text-sm">{rest.map((c) => <li key={c.id}>{c.title}</li>)}</ul>
        </details>
      )}
    </Panel>
  );
}

export function HelpPanel({ session, work, open, onToggle }: LiveProps & { open: boolean; onToggle: () => void }) {
  const { w, repo, nameOf } = useWorkspace();
  const current = session.phase === "work" && work && !work.outcome ? work : null;
  const stage = session.content.stages.find((s) => s.key === current?.stage);
  const notes = useAdvisorNotes(session.id);
  const noteIssue = current?.issueId ?? null;
  const note = notes?.find((n) => n.issueId === noteIssue)?.text ?? "";
  const drafted = current?.draft.actions.filter((a) => a.description.trim()) ?? [];
  const agreed = w.actions.filter((a) => a.sessionId === session.id && a.status !== "withdrawn");

  return (
    <Panel side="right" label="Notes and prompts" open={open} onToggle={onToggle}>
      {current && stage && stage.key !== "discuss" && (
        <div>
          <label htmlFor="side-notes" className="mb-2 block text-sm font-semibold">Shared notes</label>
          <DraftText
            id="side-notes"
            key={`notes:${current.id}`}
            saveKey={`notes:${current.id}`}
            value={current.sharedNotes}
            onSave={(sharedNotes) => repo.saveWork(session.id, current.issueId, { sharedNotes })}
            placeholder="Facts, options, unknowns"
          />
        </div>
      )}
      {stage && stage.prompts.length > 0 && (
        <details>
          <summary className="text-sm font-semibold">Prompts for {stage.label}</summary>
          <ul className="mt-2 space-y-1.5 font-statement">{stage.prompts.map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}
      <div>
        <Heading>Actions this session</Heading>
        {agreed.length + drafted.length === 0 && <p className="text-sm text-muted">None yet.</p>}
        <ul className="space-y-1.5 text-sm">
          {agreed.map((a) => <li key={a.id}><strong>{nameOf(a.ownerId)}</strong>: {a.description}, {formatDate(a.dueDate)}</li>)}
          {drafted.map((a) => <li key={a.key} className="text-muted">Draft: {a.description}</li>)}
        </ul>
      </div>
      {current && (
        <div>
          <Heading>Related issues</Heading>
          <RelatedIssues issueId={current.issueId} />
        </div>
      )}
      <details>
        <summary className="text-sm font-semibold">In the room ({session.attendeeIds.length})</summary>
        <div className="mt-1">
          {w.people.filter((p) => p.active || session.attendeeIds.includes(p.id)).map((p) => (
            <label key={p.id} className="flex min-h-9 items-center gap-2 text-[15px]">
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={session.attendeeIds.includes(p.id)}
                onChange={(e) => void saves.perform(() => repo.updateSession(session.id, { attendeeIds: e.target.checked ? [...session.attendeeIds, p.id] : session.attendeeIds.filter((x) => x !== p.id) }))}
              />
              {p.name}
            </label>
          ))}
          <AddPerson onAdded={(p) => void saves.perform(() => repo.updateSession(session.id, { attendeeIds: [...session.attendeeIds, p.id] }))} />
        </div>
      </details>
      {notes && (
        <div className="rounded-lg border border-warn/40 bg-warn-soft p-3">
          <label htmlFor="advisor-note" className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-warn">
            <Lock className="size-4" /> Advisor only{noteIssue ? ", this issue" : ", whole session"}
          </label>
          <DraftText
            id="advisor-note"
            key={`advisor:${session.id}:${noteIssue}`}
            saveKey={`advisor:${session.id}:${noteIssue}`}
            value={note}
            onSave={(text) => repo.saveAdvisorNote(session.id, noteIssue, text)}
          />
          <p className="mt-1 text-xs text-warn">Visible here if you share this screen. Use Present before sharing.</p>
        </div>
      )}
    </Panel>
  );
}
