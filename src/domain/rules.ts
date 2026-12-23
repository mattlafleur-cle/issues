import { isIsoDate } from "./dates";
import type {
  Action,
  FollowUpKind,
  Id,
  Issue,
  IsoDate,
  OutcomeKind,
  Priorities,
  Session,
  SolveDraft,
} from "./types";

export const OUTCOME_LABELS: Record<OutcomeKind, string> = {
  solved_decision: "Solved by decision",
  solved_actions: "Solved with actions",
  more_info: "More information needed",
  follow_up: "Follow up later",
  not_relevant: "No longer relevant",
  resolved_by_other: "Resolved by another issue",
};

export const FOLLOW_UP_LABELS: Record<FollowUpKind, string> = {
  research: "More information needed",
  escalated: "Escalated",
  deferred: "Deferred",
  rock: "Proposed quarterly Rock",
};

export const closesIssue = (o: OutcomeKind) => o !== "more_info" && o !== "follow_up";
export const usesActions = (o: OutcomeKind | null) => o === "solved_actions" || o === "more_info";

/** Puts an issue in a rank. An issue holds one rank and a rank holds one issue. */
export function assignRank(p: Priorities, issueId: Id, rank: 1 | 2 | 3): Priorities {
  const next = p.map((id) => (id === issueId ? null : id)) as Priorities;
  // Choosing the rank an issue already holds clears it.
  if (p[rank - 1] !== issueId) next[rank - 1] = issueId;
  return next;
}

export function prioritiesProblem(p: readonly (Id | null)[]): string | null {
  if (p.length !== 3) return "Choose up to three priorities.";
  const chosen = p.filter((id): id is Id => id !== null);
  return new Set(chosen).size === chosen.length ? null : "Each issue can hold only one rank.";
}

export function newDraft(commitId: Id): SolveDraft {
  return {
    commitId,
    outcome: null,
    decision: "",
    communication: "",
    actions: [],
    followUpKind: "deferred",
    detail: "",
    nextStep: "",
    reviewDate: "",
    bringBackById: null,
    otherDecisionId: null,
  };
}

/** Field errors keyed for the form. An empty object means the draft can be confirmed. */
export function validateDraft(d: SolveDraft, peopleIds: ReadonlySet<Id>): Record<string, string> {
  const e: Record<string, string> = {};
  const need = (key: string, value: string, message: string) => {
    if (!value.trim()) e[key] = message;
  };
  if (!d.outcome) return { outcome: "Choose how this issue ends today." };
  if (d.outcome === "solved_decision" || d.outcome === "solved_actions")
    need("decision", d.decision, "Write down what was decided.");
  if (usesActions(d.outcome)) {
    if (d.actions.length === 0) e.actions = "Add at least one action.";
    for (const a of d.actions) {
      need(`${a.key}.description`, a.description, "Say what will be done.");
      if (!a.ownerId || !peopleIds.has(a.ownerId)) e[`${a.key}.owner`] = "Choose one accountable person.";
      if (!isIsoDate(a.dueDate)) e[`${a.key}.due`] = "Choose a due date.";
    }
  }
  if (d.outcome === "more_info") need("detail", d.detail, "Record the question to answer.");
  if (d.outcome === "not_relevant") need("detail", d.detail, "Give a short reason.");
  if (d.outcome === "follow_up") {
    need("detail", d.detail, "Record the destination or reason.");
    if (d.reviewDate && !isIsoDate(d.reviewDate)) e.reviewDate = "Choose a valid date.";
    if (!d.reviewDate && !d.nextStep.trim()) e.reviewDate = "Add a review date or a next step.";
    if (!d.bringBackById || !peopleIds.has(d.bringBackById)) e.bringBack = "Choose who will bring it back.";
  }
  if (d.outcome === "resolved_by_other" && !d.otherDecisionId) e.other = "Choose the decision that resolves it.";
  return e;
}

export const isOverdue = (a: Action, today: IsoDate) => a.status === "open" && a.dueDate < today;

/** Carried over means it was already on the list when an earlier session finished. */
export const isCarriedOver = (issue: Issue, sessions: readonly Session[]) =>
  sessions.some((s) => s.finalizedAt !== null && s.finalizedAt > issue.createdAt);

export const isReviewDue = (issue: Issue, today: IsoDate) =>
  issue.status === "open" && !!issue.followUp?.reviewDate && issue.followUp.reviewDate <= today;

export const byOrder = (a: Issue, b: Issue) => a.order - b.order || a.createdAt - b.createdAt;
