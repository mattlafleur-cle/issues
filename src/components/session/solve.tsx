"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { AddPerson } from "@/components/add-person";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { RuleError } from "@/domain/errors";
import { daysBetween, formatDate, isIsoDate } from "@/domain/dates";
import { defaultDueDate } from "@/domain/projection";
import { FOLLOW_UP_LABELS, OUTCOME_LABELS, usesActions, validateDraft } from "@/domain/rules";
import type { ActionDraft, OutcomeKind, SessionIssue, SolveDraft } from "@/domain/types";
import { cn } from "@/lib/cn";
import { useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import { randomId } from "@/storage/repository";
import type { LiveProps } from "./context";

const HELP: Record<OutcomeKind, string> = {
  solved_decision: "A choice or clarification settles it",
  solved_actions: "A decision, plus who does what by when",
  more_info: "Someone finds out, and it stays open",
  follow_up: "Escalate, defer or propose as a Rock",
  not_relevant: "Archive it with a reason",
  resolved_by_other: "Another decision already covers it",
};

export function Solve({ session, work, present }: LiveProps & { work: SessionIssue }) {
  const { w, repo, nameOf } = useWorkspace();
  const id = useId();
  const key = `draft:${work.id}`;
  const stored = JSON.stringify(work.draft);
  const [seen, setSeen] = useState(stored);
  const [draft, setDraft] = useState<SolveDraft>(() => saves.latest(key, work.draft));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  if (stored !== seen) {
    setSeen(stored);
    if (JSON.stringify(draft) === seen) setDraft(work.draft);
  }

  const people = w.people.filter((p) => p.active);
  const due = defaultDueDate(session);
  const update = (patch: Partial<SolveDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setErrors({});
    saves.schedule(key, next, work.draft, () => repo.saveWork(session.id, work.issueId, { draft: next }));
  };
  const blank = (): ActionDraft => ({ key: randomId(), description: "", ownerId: null, dueDate: due });
  const choose = (outcome: OutcomeKind) =>
    update({ outcome, ...(usesActions(outcome) && draft.actions.length === 0 ? { actions: [blank()] } : {}) });
  const setAction = (k: string, patch: Partial<ActionDraft>) =>
    update({ actions: draft.actions.map((a) => (a.key === k ? { ...a, ...patch } : a)) });

  const review = () => {
    const found = validateDraft(draft, new Set(people.map((p) => p.id)));
    setErrors(found);
    if (Object.keys(found).length === 0) return setReading(true);
    announce("A few details are missing.", "alert");
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-solve] [aria-invalid="true"]')?.focus());
  };
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await saves.perform(async () => {
      if (!(await saves.flush())) throw new RuleError("Some text is not saved yet. Choose Retry, then confirm.");
      await repo.confirmOutcome(session.id, work.issueId, draft);
      return true;
    });
    setBusy(false);
    if (!ok) setReading(false);
  };

  const outcome = draft.outcome;
  const solved = outcome === "solved_decision" || outcome === "solved_actions";
  const usable = w.decisions.filter(
    (d) => !d.withdrawnAt && d.issueId !== work.issueId && (d.outcome === "solved_decision" || d.outcome === "solved_actions") && (!present || d.sessionId === session.id),
  );
  const issueTitle = (issueId: string) => w.issues.find((i) => i.id === issueId)?.title ?? "";

  if (reading && outcome) {
    const other = usable.find((d) => d.id === draft.otherDecisionId);
    return (
      <div className="space-y-4 rounded-xl border-2 border-brand bg-card p-5" data-testid="read-back">
        <h3 className="font-semibold text-brand">Read this back to the room</h3>
        <div className={cn("space-y-2 font-statement text-2xl leading-snug", present && "text-4xl")}>
          {solved && <p className="whitespace-pre-wrap">{draft.decision}</p>}
          {outcome === "more_info" && <p>We need to know: {draft.detail}</p>}
          {outcome === "follow_up" && (
            <p>
              {FOLLOW_UP_LABELS[draft.followUpKind]}: {draft.detail}. {draft.nextStep && `Next step: ${draft.nextStep}. `}
              {nameOf(draft.bringBackById)} will bring it back{draft.reviewDate && ` on ${formatDate(draft.reviewDate)}`}.
            </p>
          )}
          {outcome === "not_relevant" && <p>No longer relevant: {draft.detail}</p>}
          {outcome === "resolved_by_other" && other && <p>Resolved by the decision on &quot;{issueTitle(other.issueId)}&quot;: {other.text}</p>}
          {usesActions(outcome) && (
            <ul className="space-y-1">
              {draft.actions.map((a) => <li key={a.key}><strong>{nameOf(a.ownerId)}</strong>: {a.description}, by {formatDate(a.dueDate)}.</li>)}
            </ul>
          )}
          {solved && draft.communication.trim() && <p className="text-lg">To communicate: {draft.communication}</p>}
        </div>
        <p className="text-lg font-medium">{solved || outcome === "resolved_by_other" ? session.content.solveCheck : "Is this the right way to leave it today?"}</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" size="lg" disabled={busy} autoFocus onClick={() => void confirm()}>Yes, confirm</Button>
          <Button size="lg" onClick={() => setReading(false)}>Not yet, change it</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-solve>
      <fieldset>
        <legend className="mb-2 font-medium">How does this issue end today?</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(OUTCOME_LABELS) as OutcomeKind[]).map((o) => (
            <label key={o} className="flex cursor-pointer gap-2.5 rounded-lg border border-field bg-card p-3 has-checked:border-brand has-checked:bg-soft has-focus-visible:outline-3 has-focus-visible:outline-brand">
              <input type="radio" name={`${id}-outcome`} className="mt-1 size-4 accent-brand" checked={outcome === o} onChange={() => choose(o)} />
              <span>
                <span className="block font-medium">{OUTCOME_LABELS[o]}</span>
                <span className="block text-sm text-muted">{HELP[o]}</span>
              </span>
            </label>
          ))}
        </div>
        {errors.outcome && <p className="mt-1 text-sm font-medium text-alert">{errors.outcome}</p>}
      </fieldset>

      {solved && (
        <Field id={`${id}-decision`} label="The decision" error={errors.decision}>
          {(a) => <Textarea {...a} className={cn("text-lg", present && "text-2xl")} value={draft.decision} onChange={(e) => update({ decision: e.target.value })} />}
        </Field>
      )}
      {outcome === "more_info" && (
        <Field id={`${id}-question`} label="The question to answer" error={errors.detail}>
          {(a) => <Textarea {...a} value={draft.detail} onChange={(e) => update({ detail: e.target.value })} />}
        </Field>
      )}
      {outcome === "not_relevant" && (
        <Field id={`${id}-reason`} label="Why it no longer matters" error={errors.detail}>
          {(a) => <Textarea {...a} value={draft.detail} onChange={(e) => update({ detail: e.target.value })} />}
        </Field>
      )}
      {outcome === "resolved_by_other" && (
        <Field id={`${id}-other`} label="Which decision resolves it?" error={errors.other} hint={usable.length === 0 ? "No other issue has been solved yet." : undefined}>
          {(a) => (
            <Select {...a} value={draft.otherDecisionId ?? ""} onChange={(e) => update({ otherDecisionId: e.target.value || null })}>
              <option value="">Choose a decision</option>
              {usable.map((d) => <option key={d.id} value={d.id}>{issueTitle(d.issueId)}: {d.text.slice(0, 90)}</option>)}
            </Select>
          )}
        </Field>
      )}
      {outcome === "follow_up" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-kind`} label="What happens to it">
            {(a) => (
              <Select {...a} value={draft.followUpKind} onChange={(e) => update({ followUpKind: e.target.value as SolveDraft["followUpKind"] })}>
                <option value="deferred">Defer it</option>
                <option value="escalated">Escalate it</option>
                <option value="rock">Propose it as a {session.content.terms.quarterlyPriority}</option>
              </Select>
            )}
          </Field>
          <Field id={`${id}-back`} label="Who will bring it back" error={errors.bringBack}>
            {(a) => <PersonSelect {...a} value={draft.bringBackById} onChange={(v) => update({ bringBackById: v })} />}
          </Field>
          <Field id={`${id}-dest`} label={draft.followUpKind === "deferred" ? "Reason" : "Destination or reason"} error={errors.detail} className="sm:col-span-2">
            {(a) => <Input {...a} value={draft.detail} onChange={(e) => update({ detail: e.target.value })} />}
          </Field>
          <Field id={`${id}-review`} label="Next review date" error={errors.reviewDate}>
            {(a) => <Input {...a} type="date" value={draft.reviewDate} onChange={(e) => update({ reviewDate: e.target.value })} />}
          </Field>
          <Field id={`${id}-next`} label="Or the next step">
            {(a) => <Input {...a} value={draft.nextStep} onChange={(e) => update({ nextStep: e.target.value })} />}
          </Field>
        </div>
      )}

      {usesActions(outcome) && (
        <fieldset className="space-y-3">
          <legend className="font-medium">{outcome === "more_info" ? "Who will find out, and by when?" : "Who will do what, by when?"}</legend>
          {errors.actions && <p className="text-sm font-medium text-alert">{errors.actions}</p>}
          {draft.actions.map((a, n) => {
            const large = (isIsoDate(a.dueDate) && daysBetween(session.date, a.dueDate) > 14) || a.description.length > 140;
            return (
              <div key={a.key} role="group" aria-label={`Action ${n + 1}`} className="grid gap-3 rounded-lg border border-line bg-card p-3 sm:grid-cols-[1fr_11rem_10rem_auto]">
                <Field id={`${a.key}-d`} label="What" error={errors[`${a.key}.description`]}>
                  {(x) => <Input {...x} value={a.description} onChange={(e) => setAction(a.key, { description: e.target.value })} />}
                </Field>
                <Field id={`${a.key}-o`} label="Who" error={errors[`${a.key}.owner`]}>
                  {(x) => <PersonSelect {...x} value={a.ownerId} onChange={(ownerId) => setAction(a.key, { ownerId })} />}
                </Field>
                <Field id={`${a.key}-w`} label="By when" error={errors[`${a.key}.due`]}>
                  {(x) => <Input {...x} type="date" value={a.dueDate} onChange={(e) => setAction(a.key, { dueDate: e.target.value })} />}
                </Field>
                <Button size="icon" variant="ghost" className="mt-6" aria-label={`Remove action ${n + 1}`} onClick={() => update({ actions: draft.actions.filter((y) => y.key !== a.key) })}><Trash2 /></Button>
                {large && <p className="text-sm text-warn sm:col-span-4">This is a bigger commitment. What first step could be done by {formatDate(due)}?</p>}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => update({ actions: [...draft.actions, blank()] })}><Plus /> Add action</Button>
            <AddPerson />
          </div>
        </fieldset>
      )}
      {outcome === "follow_up" && <AddPerson />}

      {solved && (
        <Field id={`${id}-comm`} label="Who needs to be told? (optional)">
          {(a) => <Input {...a} value={draft.communication} onChange={(e) => update({ communication: e.target.value })} />}
        </Field>
      )}
      {outcome && (
        <div className="flex justify-end">
          <Button variant="primary" size="lg" onClick={review}>Read it back</Button>
        </div>
      )}
    </div>
  );
}

function PersonSelect({ value, onChange, ...aria }: { id: string; value: string | null; onChange: (id: string | null) => void }) {
  const { w } = useWorkspace();
  return (
    <Select {...aria} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Choose one person</option>
      {w.people.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </Select>
  );
}
