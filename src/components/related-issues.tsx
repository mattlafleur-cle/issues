"use client";

import { useId } from "react";
import { byOrder } from "@/domain/rules";
import type { Id, Relationship } from "@/domain/types";
import { useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import { Badge, Select } from "./ui/field";

export const relatedIds = (relationships: Relationship[], issueId: Id) =>
  new Set(
    relationships
      .filter((r) => r.kind !== "from_action" && (r.fromId === issueId || r.toId === issueId))
      .map((r) => (r.fromId === issueId ? r.toId : r.fromId)),
  );

function describe(r: Relationship, issueId: Id): string {
  const source = r.fromId === issueId;
  if (r.kind === "tangent") return source ? "Tangent from this" : "This was a tangent from";
  if (r.kind === "split") return source ? "Split off from this" : "Split from";
  if (r.kind === "resolved_by") return source ? "Resolved by" : "Also resolved";
  return "Related";
}

export function RelatedIssues({ issueId }: { issueId: Id }) {
  const { w, repo } = useWorkspace();
  const id = useId();
  const links = w.relationships.filter((r) => r.kind !== "from_action" && (r.fromId === issueId || r.toId === issueId));
  const linked = relatedIds(w.relationships, issueId);
  const fromAction = w.relationships.find((r) => r.kind === "from_action" && r.toId === issueId);
  const action = w.actions.find((a) => a.id === fromAction?.fromId);
  const options = w.issues.filter((i) => i.status === "open" && i.id !== issueId && !linked.has(i.id)).sort(byOrder);
  return (
    <div className="space-y-3 text-[15px]">
      {action && <p>Raised from the action &quot;{action.description}&quot;.</p>}
      {links.length > 0 ? (
        <ul className="space-y-1.5">
          {links.map((r) => {
            const other = w.issues.find((i) => i.id === (r.fromId === issueId ? r.toId : r.fromId));
            return (
              other && (
                <li key={r.id}>
                  <span className="text-muted">{describe(r, issueId)}: </span>
                  {other.title} {other.status !== "open" && <Badge>{other.status === "solved" ? "Solved" : "Closed"}</Badge>}
                </li>
              )
            );
          })}
        </ul>
      ) : (
        <p className="text-muted">Nothing linked yet.</p>
      )}
      {options.length > 0 && (
        <>
          <label className="sr-only" htmlFor={id}>Link another issue</label>
          <Select id={id} value="" onChange={(e) => e.target.value && void saves.perform(() => repo.linkIssues(issueId, e.target.value))}>
            <option value="">Link another issue...</option>
            {options.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
          </Select>
        </>
      )}
    </div>
  );
}
