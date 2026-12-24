"use client";

import { useId, useState } from "react";
import { FOLLOW_UP_LABELS, sourceLabel } from "@/domain/rules";
import { formatDate } from "@/domain/dates";
import { ISSUE_SOURCES, type Issue } from "@/domain/types";
import { useInbox, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Badge, Field, Input, Select, Textarea } from "./ui/field";
import { Received } from "./received";
import { RelatedIssues } from "./related-issues";

export function IssueDialog({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const { w, repo, nameOf } = useWorkspace();
  const id = useId();
  const received = useInbox()?.items.filter((i) => i.issueId === issue.id && i.status !== "sent") ?? [];
  const [busy, setBusy] = useState(false);
  const people = w.people.filter((p) => p.active || p.id === issue.submitterId || p.id === issue.ownerId);
  const personOptions = (
    <>
      <option value="">Not recorded</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </>
  );
  return (
    <Dialog open onOpenChange={onClose} title="Issue details" wide>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const get = (k: string) => String(form.get(k) ?? "").trim();
          setBusy(true);
          const ok = await saves.perform(async () => {
            await repo.updateIssue(issue.id, {
              title: get("title"),
              context: get("context"),
              desiredOutcome: get("outcome"),
              source: get("source"),
              category: get("category"),
              tags: get("tags").split(",").map((t) => t.trim()).filter(Boolean),
              submitterId: get("by") || null,
              ownerId: get("owner") || null,
              date: get("date") || null,
              horizon: get("horizon") === "long" ? "long" : "near",
            });
            return true;
          });
          setBusy(false);
          if (ok) {
            announce("Issue saved.");
            onClose();
          }
        }}
      >
        <Field id={`${id}-t`} label="Title" hint={issue.title !== issue.originalTitle ? `First raised as: ${issue.originalTitle}` : undefined}>
          {(a) => <Input {...a} name="title" required defaultValue={issue.title} />}
        </Field>
        {issue.realIssue && <p className="font-statement text-lg">{issue.realIssue}</p>}
        {issue.followUp && (
          <p className="text-sm">
            <Badge tone="warn">{FOLLOW_UP_LABELS[issue.followUp.kind]}</Badge> {issue.followUp.detail}
            {issue.followUp.nextStep && `. Next step: ${issue.followUp.nextStep}`}
            {issue.followUp.reviewDate && `. Review ${formatDate(issue.followUp.reviewDate)}`}
            {issue.followUp.bringBackById && `. ${nameOf(issue.followUp.bringBackById)} will bring it back`}.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-c`} label="Context">{(a) => <Textarea {...a} name="context" defaultValue={issue.context} />}</Field>
          <Field id={`${id}-o`} label="Desired outcome">{(a) => <Textarea {...a} name="outcome" defaultValue={issue.desiredOutcome} />}</Field>
          <Field id={`${id}-by`} label="Raised by">{(a) => <Select {...a} name="by" defaultValue={issue.submitterId ?? ""}>{personOptions}</Select>}</Field>
          <Field id={`${id}-ow`} label="Owner">{(a) => <Select {...a} name="owner" defaultValue={issue.ownerId ?? ""}>{personOptions}</Select>}</Field>
          <Field id={`${id}-s`} label="Came from">
            {(a) => (
              <Select {...a} name="source" defaultValue={issue.source}>
                <option value="">Not recorded</option>
                {ISSUE_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s, w.team.settings.content.terms)}</option>)}
              </Select>
            )}
          </Field>
          <Field id={`${id}-h`} label="List">
            {(a) => (
              <Select {...a} name="horizon" defaultValue={issue.horizon}>
                <option value="near">Near-term</option>
                <option value="long">Long-term</option>
              </Select>
            )}
          </Field>
          <Field id={`${id}-cat`} label="Category">{(a) => <Input {...a} name="category" defaultValue={issue.category} />}</Field>
          <Field id={`${id}-tags`} label="Tags, separated by commas">{(a) => <Input {...a} name="tags" defaultValue={issue.tags.join(", ")} />}</Field>
          <Field id={`${id}-d`} label="Date">{(a) => <Input {...a} type="date" name="date" defaultValue={issue.date ?? ""} />}</Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={busy}>Save issue</Button>
        </div>
      </form>
      <div className="mt-6 border-t border-line pt-4">
        <h3 className="mb-2 font-semibold">Related issues</h3>
        <RelatedIssues issueId={issue.id} />
      </div>
      {received.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <h3 className="font-semibold">From the inbox</h3>
          <p className="mb-2 text-sm text-muted">Only you see these. They never appear in presentation or the recap.</p>
          <Received items={received} />
        </div>
      )}
    </Dialog>
  );
}
