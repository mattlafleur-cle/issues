"use client";

import { Archive, ArrowDown, ArrowUp, GripVertical, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { IssueDialog } from "@/components/issue-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Empty, Field, Input, Select } from "@/components/ui/field";
import { daysBetween, formatDate, localDate } from "@/domain/dates";
import { byOrder, FOLLOW_UP_LABELS, isCarriedOver, isReviewDue, sourceLabel } from "@/domain/rules";
import { ISSUE_SOURCES, type Horizon, type Id, type Issue } from "@/domain/types";
import { useToday, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";

type View = "open" | "solved" | "closed";

export default function IssuesPage() {
  const { w, repo, nameOf } = useWorkspace();
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("open");
  const [by, setBy] = useState("");
  const [from, setFrom] = useState("");
  const [editing, setEditing] = useState<Id | null>(null);
  const [archiving, setArchiving] = useState<Issue | null>(null);
  const q = query.trim().toLowerCase();
  const { terms } = w.team.settings.content;
  const inView = (i: Issue) => (view === "open" ? i.status === "open" : view === "solved" ? i.status === "solved" : i.status === "archived" || i.status === "dropped");
  const shown = w.issues
    .filter(inView)
    .filter((i) => !by || i.submitterId === by)
    .filter((i) => !from || i.source === from)
    .filter((i) => !q || [i.title, i.originalTitle, i.realIssue, i.context, i.category, sourceLabel(i.source, terms), ...i.tags].join(" ").toLowerCase().includes(q))
    .sort(view === "open" ? byOrder : (a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
  const edited = w.issues.find((i) => i.id === editing);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-5 py-6">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Issues</h1>
        <Input aria-label="Search issues" placeholder="Search issues" className="w-52" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Raised by" className="w-44" value={by} onChange={(e) => setBy(e.target.value)}>
          <option value="">Raised by all</option>
          {w.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select aria-label="Came from" className="w-44" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">Any source</option>
          {ISSUE_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s, terms)}</option>)}
        </Select>
        <Select aria-label="Show" className="w-36" value={view} onChange={(e) => setView(e.target.value as View)}>
          <option value="open">Open</option>
          <option value="solved">Solved</option>
          <option value="closed">Archived</option>
        </Select>
      </div>

      {view === "open" ? (
        (["near", "long"] as const).map((h) => (
          <IssueSection key={h} horizon={h} issues={shown.filter((i) => i.horizon === h)} filtered={!!q || !!by || !!from} onEdit={setEditing} onArchive={setArchiving} />
        ))
      ) : shown.length === 0 ? (
        <Empty title={view === "solved" ? "No solved issues to show" : "Nothing archived"} />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {shown.map((i) => {
            const decision = w.decisions.find((d) => d.issueId === i.id && !d.withdrawnAt);
            return (
              <li key={i.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <div className="min-w-60 flex-1">
                  <button type="button" className="text-left font-medium underline-offset-4 hover:underline" onClick={() => setEditing(i.id)}>{i.title}</button>{" "}
                  <Badge tone={i.status === "solved" ? "brand" : "plain"}>
                    {i.status === "dropped" ? "No longer relevant" : i.status === "archived" ? "Archived" : i.resolvedByDecisionId ? "Resolved by another issue" : "Solved"}
                  </Badge>
                  {(i.closedReason || decision?.text) && <p className="text-sm text-muted">{i.closedReason || decision?.text}</p>}
                  <p className="text-sm text-muted">
                    {i.closedAt && `Closed ${formatDate(localDate(i.closedAt, w.team.settings.timeZone))}`}
                    {i.submitterId && `, raised by ${nameOf(i.submitterId)}`}
                  </p>
                </div>
                <Button size="sm" onClick={() => void saves.perform(() => repo.restoreIssue(i.id))}>
                  <RotateCcw /> Reopen
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {edited && <IssueDialog key={edited.id} issue={edited} onClose={() => setEditing(null)} />}
      <Dialog open={!!archiving} onOpenChange={() => setArchiving(null)} title="Archive this issue?" description={archiving?.title}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get("reason"));
            await saves.perform(() => repo.archiveIssue(archiving!.id, reason));
            setArchiving(null);
          }}
        >
          <Field id="archive-reason" label="Reason (optional)" hint="You can reopen it later from the Archived list.">
            {(a) => <Input {...a} name="reason" />}
          </Field>
          <div className="flex justify-end gap-3">
            <Button onClick={() => setArchiving(null)}>Cancel</Button>
            <Button type="submit" variant="primary">Archive</Button>
          </div>
        </form>
      </Dialog>
    </main>
  );
}

function IssueSection({ horizon, issues, filtered, onEdit, onArchive }: { horizon: Horizon; issues: Issue[]; filtered: boolean; onEdit: (id: Id) => void; onArchive: (i: Issue) => void }) {
  const { w, repo, nameOf } = useWorkspace();
  const today = useToday();
  const [title, setTitle] = useState("");
  const [dragged, setDragged] = useState<Id | null>(null);
  const [over, setOver] = useState<Id | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const label = horizon === "near" ? "Near-term" : "Long-term";
  const live = w.sessions.find((s) => s.status === "active");

  const move = (id: Id, to: number) => {
    const ids = issues.map((i) => i.id).filter((x) => x !== id);
    ids.splice(to, 0, id);
    void saves.perform(() => repo.reorderIssues(ids));
    announce(`Moved to position ${to + 1} of ${issues.length}.`);
  };

  return (
    <section aria-label={`${label} issues`}>
      <h2 className="mb-2 font-semibold">
        {label} <span className="font-normal text-muted">({issues.length})</span>
      </h2>
      <div className="rounded-xl border border-line bg-card">
        <form
          className="flex gap-2 border-b border-line p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const value = title.trim();
            if (!value) return;
            setTitle("");
            if (!(await saves.perform(() => repo.addIssue({ title: value, horizon }, { sessionId: live?.id })))) setTitle(value);
            input.current?.focus();
          }}
        >
          <Input ref={input} aria-label={`Add a ${label.toLowerCase()} issue`} placeholder={horizon === "near" ? "What is getting in the way?" : "Something to solve in a later quarter"} value={title} onChange={(e) => setTitle(e.target.value)} />
          <Button type="submit" variant={horizon === "near" ? "primary" : "outline"}>Add</Button>
        </form>
        {issues.length === 0 && (
          <p className="px-4 py-6 text-center text-muted">{filtered ? "Nothing matches." : horizon === "near" ? "Nothing on the list. Type the first issue above." : "No long-term issues."}</p>
        )}
        <ul className="divide-y divide-line">
          {issues.map((i, n) => {
            const age = Math.max(0, daysBetween(localDate(i.createdAt, w.team.settings.timeZone), today));
            return (
              <li
                key={i.id}
                draggable
                onDragStart={(e) => {
                  setDragged(i.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (!dragged || !issues.some((x) => x.id === dragged)) return;
                  e.preventDefault();
                  setOver(i.id);
                }}
                onDrop={() => {
                  if (dragged && dragged !== i.id) move(dragged, n);
                }}
                onDragEnd={() => {
                  setDragged(null);
                  setOver(null);
                }}
                className={`flex items-center gap-2 px-3 py-2.5 ${over === i.id && dragged !== i.id ? "bg-soft" : ""}`}
              >
                <GripVertical className="hidden size-4 shrink-0 cursor-grab text-field sm:block" aria-hidden />
                <div className="min-w-0 flex-1">
                  <button type="button" className="text-left font-medium underline-offset-4 hover:underline" onClick={() => onEdit(i.id)}>{i.title}</button>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                    {isCarriedOver(i, w.sessions) ? <Badge>Carried over</Badge> : <Badge tone="brand">New</Badge>}
                    <span>{age === 0 ? "Today" : `${age} ${age === 1 ? "day" : "days"}`}</span>
                    {i.submitterId && <span>{nameOf(i.submitterId)}</span>}
                    {i.source && <span>{sourceLabel(i.source, w.team.settings.content.terms)}</span>}
                    {i.followUp && (
                      <Badge tone={isReviewDue(i, today) ? "alert" : "warn"}>
                        {FOLLOW_UP_LABELS[i.followUp.kind]}
                        {i.followUp.reviewDate && `, review ${formatDate(i.followUp.reviewDate)}`}
                      </Badge>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0">
                  <Button size="icon" variant="ghost" disabled={n === 0} aria-label={`Move up: ${i.title}`} onClick={() => move(i.id, n - 1)}><ArrowUp /></Button>
                  <Button size="icon" variant="ghost" disabled={n === issues.length - 1} aria-label={`Move down: ${i.title}`} onClick={() => move(i.id, n + 1)}><ArrowDown /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Archive: ${i.title}`} onClick={() => onArchive(i)}><Archive /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
