"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Empty, Field, Input, Select } from "@/components/ui/field";
import { GoLink } from "@/components/app-gate";
import { formatDate, localDate } from "@/domain/dates";
import { isOverdue } from "@/domain/rules";
import { CompletionRate } from "@/components/completion-rate";
import type { Action } from "@/domain/types";
import { useToday, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";

const FILTERS = { open: "Open", overdue: "Overdue", done: "Completed" } as const;
type Filter = keyof typeof FILTERS;

export default function ActionsPage() {
  const { w, repo, nameOf, base } = useWorkspace();
  const today = useToday();
  const requested = useSearchParams().get("show");
  const [filter, setFilter] = useState<Filter>(requested === "overdue" ? "overdue" : "open");
  const [editing, setEditing] = useState<Action | null>(null);
  const match = (a: Action, f: Filter) => (f === "done" ? a.status === "done" : f === "overdue" ? isOverdue(a, today) : a.status === "open");
  const shown = w.actions.filter((a) => match(a, filter));

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-5 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Actions</h1>
        <div role="group" aria-label="Filter actions" className="flex rounded-lg border border-field bg-card p-1">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className="min-h-9 rounded-md px-3 font-medium aria-pressed:bg-brand aria-pressed:text-white">
              {FILTERS[f]} ({w.actions.filter((a) => match(a, f)).length})
            </button>
          ))}
        </div>
      </div>
      <CompletionRate />
      {shown.length === 0 ? (
        <Empty title={filter === "overdue" ? "Nothing is overdue" : filter === "done" ? "No completed actions yet" : "No open actions"}>
          {w.actions.length === 0 && <p>Actions appear here when the team agrees them in a session.</p>}
        </Empty>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {shown.map((a) => {
            const issue = w.issues.find((i) => i.id === a.issueId);
            const session = w.sessions.find((s) => s.id === a.sessionId);
            const raised = w.relationships.some((r) => r.kind === "from_action" && r.fromId === a.id && w.issues.some((i) => i.id === r.toId && i.status === "open"));
            return (
              <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
                <input
                  type="checkbox"
                  className="mt-1 size-5 accent-brand"
                  checked={a.status === "done"}
                  aria-label={`Done: ${a.description}`}
                  onChange={(e) => void saves.perform(() => repo.setActionStatus(a.id, e.target.checked ? "done" : "open"))}
                />
                <div className="min-w-60 flex-1">
                  <p className="font-medium">{a.description}</p>
                  <p className="text-sm">
                    {nameOf(a.ownerId)}, {isOverdue(a, today) ? <Badge tone="alert">overdue since {formatDate(a.dueDate)}</Badge> : `due ${formatDate(a.dueDate)}`}
                    {a.completedAt && `, completed ${formatDate(localDate(a.completedAt, w.team.settings.timeZone))}`}
                  </p>
                  <p className="text-sm text-muted">
                    From &quot;{issue?.title}&quot;
                    {session && (
                      <>
                        {" "}
                        {session.status === "finalized" ? (
                          <GoLink className="underline" href={`${base}/history/${session.id}`}>on {formatDate(session.date)}</GoLink>
                        ) : (
                          "in the current session"
                        )}
                      </>
                    )}
                  </p>
                </div>
                {a.status === "open" && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(a)} aria-label={`Edit: ${a.description}`}>Edit</Button>
                    <Button
                      size="sm"
                      disabled={raised}
                      onClick={async () => {
                        const r = await saves.perform(() => repo.raiseAction(a.id));
                        if (r) announce(r.created ? "Added to the Issues List, linked to this action." : "This action is already on the Issues List.");
                      }}
                    >
                      {raised ? "On the Issues List" : "Raise as issue"}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!editing} onOpenChange={() => setEditing(null)} title="Edit action" description="Past session records keep what was agreed at the time.">
        {editing && (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const ok = await saves.perform(async () => {
                await repo.updateAction(editing.id, { description: String(form.get("text")), ownerId: String(form.get("owner")), dueDate: String(form.get("due")) });
                return true;
              });
              if (ok) setEditing(null);
            }}
          >
            <Field id="act-t" label="What will be done">{(a) => <Input {...a} name="text" required defaultValue={editing.description} />}</Field>
            <Field id="act-o" label="Accountable person">
              {(a) => (
                <Select {...a} name="owner" defaultValue={editing.ownerId}>
                  {w.people.filter((p) => p.active || p.id === editing.ownerId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              )}
            </Field>
            <Field id="act-d" label="Due">{(a) => <Input {...a} type="date" name="due" required defaultValue={editing.dueDate} />}</Field>
            <div className="flex justify-end"><Button type="submit" variant="primary">Save action</Button></div>
          </form>
        )}
      </Dialog>
    </main>
  );
}
