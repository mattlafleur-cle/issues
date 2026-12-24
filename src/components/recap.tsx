"use client";

import { useId, type ReactNode } from "react";
import { formatDate } from "@/domain/dates";
import { applyRecapEdits, messageLines, minutesText, ratingText, type SharedRecap } from "@/domain/projection";
import { cn } from "@/lib/cn";
import { Textarea } from "./ui/field";

/** Renders a shared recap. It accepts projected data only, never stored records. */
export function Recap({
  base,
  edits,
  onEdit,
  editMessages = true,
}: {
  base: SharedRecap;
  edits: Record<string, string>;
  onEdit?: (edits: Record<string, string>) => void;
  /** False while messages are being written elsewhere on the same screen. */
  editMessages?: boolean;
}) {
  const recap = applyRecapEdits(base, edits);
  if (!onEdit) return <Paper recap={recap} />;
  return (
    <>
      <div className="no-print">
        <Paper
          recap={recap}
          editMessages={editMessages}
          field={(key, value, label) => <EditField label={label} value={value} onChange={(v) => onEdit({ ...edits, [key]: v })} />}
        />
        {base.backlog.length > 0 && (
          <label className="mt-3 flex min-h-9 items-center gap-2">
            <input type="checkbox" className="size-4" checked={edits.hideBacklog !== "yes"} onChange={(e) => onEdit({ ...edits, hideBacklog: e.target.checked ? "" : "yes" })} />
            Include issues that were not discussed
          </label>
        )}
      </div>
      {/* Text boxes can clip on paper, so printing always uses the plain version. */}
      <div className="print-only">
        <Paper recap={recap} />
      </div>
    </>
  );
}

function EditField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <span className="block">
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      <Textarea id={id} className="min-h-11" value={value} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

function Paper({ recap: r, field, editMessages }: { recap: SharedRecap; editMessages?: boolean; field?: (key: string, value: string, label: string) => ReactNode }) {
  const text = (key: string, value: string, label: string, className?: string) =>
    field ? field(key, value, label) : value.trim() && <p className={cn("break-words whitespace-pre-wrap", className)}>{value}</p>;
  const communications = r.issues.filter((i) => field ? i.outcome === "solved_decision" || i.outcome === "solved_actions" || i.communication : i.communication.trim());
  const messages = messageLines(r.messages);
  const heading = "mt-8 mb-3 border-b border-line pb-1 text-lg font-semibold";
  return (
    <article className="recap-paper mx-auto max-w-3xl rounded-xl border border-line bg-white p-8 sm:p-10" data-testid="recap">
      <p className="font-medium text-brand">{r.firmName}</p>
      <h1 className="mt-1 text-3xl font-semibold">{r.clientName}</h1>
      <p className="text-lg">{r.teamName}</p>
      <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-[15px]">
        <dt className="text-muted">Meeting</dt>
        <dd>{r.meetingName}, {formatDate(r.date, "long")}</dd>
        <dt className="text-muted">Facilitator</dt>
        <dd>{r.facilitator}{r.scribe && `. Scribe: ${r.scribe}`}</dd>
        <dt className="text-muted">Participants</dt>
        <dd>{r.participants.join(", ") || "None recorded"}</dd>
        <dt className="text-muted">Time</dt>
        <dd>{minutesText(r.elapsedMs)}</dd>
        {r.rating && (
          <>
            <dt className="text-muted">Rating</dt>
            <dd>{ratingText(r.rating)}</dd>
          </>
        )}
      </dl>
      {(field || r.note.trim()) && <div className="mt-5">{text("note", r.note, "Opening note (optional)")}</div>}

      <h2 className={heading}>Issues addressed</h2>
      {r.issues.length === 0 && <p className="text-muted">No issues were worked in this session.</p>}
      <ol className="space-y-5">
        {r.issues.map((i, n) => {
          const real = i.realIssue.trim();
          return (
            <li key={i.id} className="keep grid grid-cols-[1.5rem_1fr] gap-2">
              <span className="font-statement text-xl text-muted">{n + 1}</span>
              <div className="min-w-0 space-y-1.5">
                {field ? text(`issue.${i.id}.real`, i.realIssue, `The issue (first raised as "${i.original}")`) : <h3 className="font-statement text-xl break-words">{real || i.original}</h3>}
                {!field && real && real !== i.original && (
                  <p className="text-sm text-muted">First raised as &quot;{i.original}&quot;{i.raisedBy && ` by ${i.raisedBy}`}</p>
                )}
                <p className="text-sm font-medium text-brand">{i.outcomeLabel}</p>
                {(i.decision || field) && i.outcome && text(`issue.${i.id}.decision`, i.decision, "Decision")}
              </div>
            </li>
          );
        })}
      </ol>

      {r.actionsByOwner.length > 0 && (
        <>
          <h2 className={heading}>Actions</h2>
          <table className="w-full text-left text-[15px]">
            <thead>
              <tr className="text-sm text-muted">
                <th className="w-1/4 py-1 pr-3 font-medium">Owner</th>
                <th className="py-1 pr-3 font-medium">Action</th>
                <th className="w-28 py-1 font-medium">Due</th>
              </tr>
            </thead>
            <tbody>
              {/* The owner repeats on every row so a page break cannot part the two. */}
              {r.actionsByOwner.flatMap((g) =>
                g.actions.map((a) => (
                  <tr key={a.id} className="keep border-t border-line align-top">
                    <td className="py-2 pr-3 font-medium">{g.owner}</td>
                    <td className="py-2 pr-3 break-words">{text(`action.${a.id}`, a.description, "Action")}</td>
                    <td className="py-2 whitespace-nowrap">{formatDate(a.dueDate)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </>
      )}

      {communications.length > 0 && (
        <>
          <h2 className={heading}>To communicate</h2>
          <ul className="space-y-2">
            {communications.map((i) => (
              <li key={i.id} className="keep">{text(`issue.${i.id}.communication`, i.communication, `About "${i.realIssue.trim() || i.original}"`)}</li>
            ))}
          </ul>
        </>
      )}

      {(messages.length > 0 || (field && editMessages)) && (
        <>
          <h2 className={heading}>Messages to share</h2>
          {field && editMessages ? (
            field("messages", r.messages, "One message per line")
          ) : (
            <ul className="list-disc space-y-1 pl-5">{messages.map((m, n) => <li key={n} className="keep break-words">{m}</li>)}</ul>
          )}
        </>
      )}

      {r.followUps.length > 0 && (
        <>
          <h2 className={heading}>Follow up</h2>
          <ul className="space-y-3">
            {r.followUps.map((f) => (
              <li key={f.id} className="keep space-y-1">
                <p><span className="font-medium">{f.issue}</span> <span className="text-sm text-brand">{f.label}</span></p>
                {text(`follow.${f.id}`, f.detail, "Reason or question")}
                <p className="text-sm text-muted">
                  {[f.nextStep && `Next step: ${f.nextStep}`, f.reviewDate && `Review ${formatDate(f.reviewDate)}`, f.bringBackBy && `${f.bringBackBy} will bring it back`].filter(Boolean).join(". ")}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}

      {r.backlog.length > 0 && (
        <>
          <h2 className={heading}>Still on the Issues List, not discussed</h2>
          <ul className="list-disc space-y-1 pl-5">{r.backlog.map((b) => <li key={b.id}>{b.title}</li>)}</ul>
        </>
      )}
    </article>
  );
}
