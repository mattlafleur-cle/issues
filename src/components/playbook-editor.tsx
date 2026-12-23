"use client";

import { useId, useState } from "react";
import type { PlaybookContent } from "@/domain/types";
import { Button } from "./ui/button";
import { Field, Input, Textarea } from "./ui/field";

/** Edits wording and defaults. The caller decides which copy is being changed. */
export function PlaybookEditor({
  content,
  onSave,
  saveLabel,
  hideDuration,
}: {
  content: PlaybookContent;
  onSave: (content: PlaybookContent) => void;
  saveLabel: string;
  hideDuration?: boolean;
}) {
  const id = useId();
  const [c, setC] = useState(content);
  const [prompts, setPrompts] = useState(() => content.stages.map((s) => s.prompts.join("\n")));
  const timing = (key: keyof PlaybookContent["timing"], value: string) =>
    setC({ ...c, timing: { ...c.timing, [key]: Number(value) } });
  const stage = (n: number, patch: Partial<PlaybookContent["stages"][number]>) =>
    setC({ ...c, stages: c.stages.map((s, i) => (i === n ? { ...s, ...patch } : s)) });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...c,
          stages: c.stages.map((s, n) => ({ ...s, prompts: prompts[n]!.split("\n").map((p) => p.trim()).filter(Boolean) })),
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {!hideDuration && (
          <Field id={`${id}-dur`} label="Session length (minutes)">
            {(a) => <Input {...a} type="number" min={1} max={600} required value={c.timing.durationMin} onChange={(e) => timing("durationMin", e.target.value)} />}
          </Field>
        )}
        <Field id={`${id}-warn`} label="Quiet warning (minutes left)">
          {(a) => <Input {...a} type="number" min={0} max={60} required value={c.timing.warningMin} onChange={(e) => timing("warningMin", e.target.value)} />}
        </Field>
        <Field id={`${id}-due`} label="Actions due after (days)">
          {(a) => <Input {...a} type="number" min={0} max={365} required value={c.timing.actionDueDays} onChange={(e) => timing("actionDueDays", e.target.value)} />}
        </Field>
      </div>
      <Field id={`${id}-q`} label="Question for choosing priorities">
        {(a) => <Textarea {...a} required value={c.prioritize.question} onChange={(e) => setC({ ...c, prioritize: { ...c.prioritize, question: e.target.value } })} />}
      </Field>
      <Field id={`${id}-q2`} label="Optional second prompt">
        {(a) => <Textarea {...a} value={c.prioritize.optionalPrompt} onChange={(e) => setC({ ...c, prioritize: { ...c.prioritize, optionalPrompt: e.target.value } })} />}
      </Field>
      {c.stages.map((s, n) => (
        <fieldset key={s.key} className="space-y-3 border-t border-line pt-4">
          <legend className="sr-only">Stage {n + 1}</legend>
          <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
            <Field id={`${id}-${s.key}-l`} label={`Stage ${n + 1} name`}>
              {(a) => <Input {...a} required value={s.label} onChange={(e) => stage(n, { label: e.target.value })} />}
            </Field>
            <Field id={`${id}-${s.key}-q`} label="Question for the room">
              {(a) => <Input {...a} required value={s.question} onChange={(e) => stage(n, { question: e.target.value })} />}
            </Field>
          </div>
          <Field id={`${id}-${s.key}-g`} label="Guidance">
            {(a) => <Textarea {...a} value={s.guidance} onChange={(e) => stage(n, { guidance: e.target.value })} />}
          </Field>
          <Field id={`${id}-${s.key}-p`} label="Prompts, one per line">
            {(a) => <Textarea {...a} value={prompts[n]} onChange={(e) => setPrompts(prompts.map((p, i) => (i === n ? e.target.value : p)))} />}
          </Field>
        </fieldset>
      ))}
      <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <Field id={`${id}-check`} label="Check before confirming">
          {(a) => <Input {...a} required value={c.solveCheck} onChange={(e) => setC({ ...c, solveCheck: e.target.value })} />}
        </Field>
        {(
          [
            ["block", "Name of this meeting block"],
            ["realIssue", "Name for the one-sentence issue"],
            ["tangent", "Name for a side topic"],
            ["quarterlyPriority", "Name for a quarterly priority"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} id={`${id}-${key}`} label={label}>
            {(a) => <Input {...a} required value={c.terms[key]} onChange={(e) => setC({ ...c, terms: { ...c.terms, [key]: e.target.value } })} />}
          </Field>
        ))}
      </div>
      <Button type="submit" variant="primary">
        {saveLabel}
      </Button>
    </form>
  );
}
