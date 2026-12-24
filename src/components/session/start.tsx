"use client";

import { useState } from "react";
import { AddPerson } from "@/components/add-person";
import { GoLink } from "@/components/app-gate";
import { CompletionRate } from "@/components/completion-rate";
import { PlaybookEditor } from "@/components/playbook-editor";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Card, Field, Input, Select } from "@/components/ui/field";
import { formatDate } from "@/domain/dates";
import { averageRating, FOLLOW_UP_LABELS, GOOD_RATING, isOverdue, isReviewDue } from "@/domain/rules";
import type { PlaybookContent } from "@/domain/types";
import { useAdvisorNotes, useInbox, useToday, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";

export function StartSession() {
  const { w, repo } = useWorkspace();
  const today = useToday();
  const { settings } = w.team;
  const [name, setName] = useState(settings.meetingName);
  const [date, setDate] = useState<string | null>(null);
  const [facilitator, setFacilitator] = useState(settings.facilitator || w.sessions[0]?.facilitator || "");
  const [scribe, setScribe] = useState("");
  const [minutes, setMinutes] = useState(String(settings.content.timing.durationMin));
  const [absent, setAbsent] = useState<ReadonlySet<string>>(new Set());
  const [custom, setCustom] = useState<PlaybookContent | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const people = w.people.filter((p) => p.active);
  const block = settings.content.terms.block;

  const start = async () => {
    setBusy(true);
    await saves.perform(() =>
      repo.startSession({
        meetingName: name,
        date: date ?? today,
        facilitator,
        scribeId: scribe || null,
        attendeeIds: people.filter((p) => !absent.has(p.id)).map((p) => p.id),
        durationMin: Number(minutes),
        content: custom ?? undefined,
      }),
    );
    setBusy(false);
  };

  return (
    <main className="mx-auto grid w-full max-w-6xl items-start gap-6 px-5 py-6 lg:grid-cols-[1.1fr_1fr]">
      <Card className="lg:order-2">
        <h1 className="text-2xl font-semibold">Start {block}</h1>
        <p className="mt-1 mb-5 text-muted">{settings.source.name}. The clock starts when you do, and includes choosing priorities.</p>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void start();
          }}
        >
          <Field id="start-name" label="Meeting name">{(a) => <Input {...a} required value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="start-date" label="Date">{(a) => <Input {...a} type="date" required value={date ?? today} onChange={(e) => setDate(e.target.value)} />}</Field>
            <Field id="start-min" label="Minutes">
              {(a) => <Input {...a} type="number" min={1} max={600} required value={minutes} onChange={(e) => setMinutes(e.target.value)} />}
            </Field>
            <Field id="start-fac" label="Facilitator">{(a) => <Input {...a} required value={facilitator} onChange={(e) => setFacilitator(e.target.value)} />}</Field>
            <Field id="start-scribe" label="Scribe (optional)">
              {(a) => (
                <Select {...a} value={scribe} onChange={(e) => setScribe(e.target.value)}>
                  <option value="">None</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              )}
            </Field>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">In the room</legend>
            {people.length === 0 && <p className="mt-1 text-sm text-muted">Add the people taking part. You will need at least one to assign an action.</p>}
            <div className="mt-1 flex flex-wrap gap-x-5">
              {people.map((p) => (
                <label key={p.id} className="flex min-h-10 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={!absent.has(p.id)}
                    onChange={() => {
                      const next = new Set(absent);
                      if (!next.delete(p.id)) next.add(p.id);
                      setAbsent(next);
                    }}
                  />
                  {p.name}
                </label>
              ))}
            </div>
            <AddPerson />
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {custom ? "Wording changed for this session" : "Change wording for this session only"}
            </Button>
            <Button type="submit" variant="primary" size="lg" disabled={busy}>Start {block}</Button>
          </div>
        </form>
        <Dialog open={editing} onOpenChange={setEditing} title="This session only" description="The team's saved wording and your playbook library stay as they are." wide>
          <PlaybookEditor
            content={custom ?? settings.content}
            hideDuration
            saveLabel="Use for this session"
            onSave={(c) => {
              setCustom(c);
              setEditing(false);
              announce("Wording set for this session only.");
            }}
          />
        </Dialog>
      </Card>
      <Preparation />
    </main>
  );
}

function Preparation() {
  const { w, nameOf, base } = useWorkspace();
  const today = useToday();
  const last = w.snapshots.reduce<(typeof w.snapshots)[number] | null>((a, b) => (!a || b.finalizedAt > a.finalizedAt ? b : a), null);
  const notes = useAdvisorNotes(last?.id)?.filter((n) => n.text.trim()) ?? [];
  const decisions = last?.recap.issues.filter((i) => i.decision && (i.outcome === "solved_actions" || i.outcome === "solved_decision")) ?? [];
  const actions = w.actions.filter((a) => a.status === "open");
  const due = w.issues.filter((i) => isReviewDue(i, today));
  const open = w.issues.filter((i) => i.status === "open");
  const oldest = [...open].sort((a, b) => a.createdAt - b.createdAt).slice(0, 5);
  const lastSession = w.sessions.find((s) => s.id === last?.id);
  const rating = lastSession && averageRating(lastSession);
  const fixes = lastSession?.attendeeIds.map((id) => lastSession.ratings[id]).filter((r) => r && r.score < GOOD_RATING && r.reason.trim()) ?? [];
  const waiting = useInbox()?.items.filter((i) => i.status === "waiting").length ?? 0;
  const heading = "font-semibold";

  if (!last && open.length === 0 && actions.length === 0 && waiting === 0)
    return (
      <section className="space-y-3 p-2">
        <h2 className="text-lg font-semibold">Before the first session</h2>
        <p className="max-w-prose text-muted">
          Ask each person what is getting in the way and put one line per answer on the Issues List. You can also start now
          and add issues as the room raises them.
        </p>
        <GoLink href={`${base}/issues`} className="font-medium underline underline-offset-4">Add issues first</GoLink>
      </section>
    );

  return (
    <section className="space-y-6" aria-label="Preparation">
      <h2 className="text-lg font-semibold">Before you start</h2>
      {waiting > 0 && (
        <p>
          {waiting} {waiting === 1 ? "submission is" : "submissions are"} waiting.{" "}
          <GoLink href={`${base}/inbox`} className="underline underline-offset-4">Sort the inbox first</GoLink>
        </p>
      )}
      <CompletionRate />
      {rating && (
        <div className="space-y-2">
          <h3 className={heading}>Last meeting rated {rating.average} out of 10</h3>
          {fixes.length > 0 && (
            <>
              <p className="text-sm text-muted">Fix this time:</p>
              <ul className="list-disc space-y-1 pl-5">{fixes.map((r, n) => <li key={n}>{r!.reason}</li>)}</ul>
            </>
          )}
        </div>
      )}
      <div className="space-y-2">
        <h3 className={heading}>Actions not finished ({actions.length})</h3>
        {actions.length === 0 && <p className="text-muted">Everything agreed so far is done.</p>}
        <ul className="space-y-2">
          {actions.slice(0, 6).map((a) => (
            <li key={a.id}>
              {a.description} <span className="text-muted">{nameOf(a.ownerId)}</span>{" "}
              {isOverdue(a, today) ? <Badge tone="alert">Overdue {formatDate(a.dueDate)}</Badge> : <Badge>Due {formatDate(a.dueDate)}</Badge>}
            </li>
          ))}
        </ul>
        {actions.length > 0 && <GoLink href={`${base}/actions`} className="text-sm underline underline-offset-4">Update actions</GoLink>}
      </div>
      {due.length > 0 && (
        <div className="space-y-2">
          <h3 className={heading}>Due back for review</h3>
          <ul className="space-y-2">
            {due.map((i) => (
              <li key={i.id}>
                {i.title} <Badge tone="warn">{FOLLOW_UP_LABELS[i.followUp!.kind]}</Badge>
                <span className="block text-sm text-muted">{i.followUp!.detail}{i.followUp!.bringBackById && `, ${nameOf(i.followUp!.bringBackById)}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {last && decisions.length > 0 && (
        <div className="space-y-2">
          <h3 className={heading}>Decided on {formatDate(last.recap.date)}</h3>
          <ul className="space-y-2">
            {decisions.map((d) => (
              <li key={d.id}>{d.decision}<span className="block text-sm text-muted">{d.realIssue || d.original}</span></li>
            ))}
          </ul>
        </div>
      )}
      {oldest.length > 0 && (
        <div className="space-y-2">
          <h3 className={heading}>Longest on the list ({open.length} open)</h3>
          <ul className="list-disc space-y-1 pl-5">{oldest.map((i) => <li key={i.id}>{i.title}</li>)}</ul>
        </div>
      )}
      {notes.length > 0 && (
        <details>
          <summary className="font-medium">Your private notes from last time</summary>
          {notes.map((n) => <p key={n.id} className="mt-2 whitespace-pre-wrap">{n.text}</p>)}
        </details>
      )}
    </section>
  );
}
