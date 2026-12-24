import { addDays, formatDate } from "./dates";
import { elapsed } from "./clock";
import { averageRating, byOrder, FOLLOW_UP_LABELS, OUTCOME_LABELS } from "./rules";
import type {
  Action,
  Client,
  Decision,
  Id,
  Issue,
  IsoDate,
  Ms,
  OutcomeKind,
  Person,
  Session,
  SessionIssue,
  Team,
} from "./types";

/*
 * The only route from stored records to anything a client can see: presentation,
 * recap, clipboard, print and export. Each output field is copied by name. Advisor notes
 * live in another store and are not part of SharedSource, so they cannot be passed in.
 */
export interface SharedSource {
  firmName: string;
  client: Client;
  team: Team;
  session: Session;
  sessionIssues: SessionIssue[];
  issues: Issue[];
  people: Person[];
  decisions: Decision[];
  actions: Action[];
}

export interface RecapIssue {
  id: Id;
  original: string;
  realIssue: string;
  raisedBy: string;
  outcome: OutcomeKind | null;
  outcomeLabel: string;
  decision: string;
  communication: string;
}

export interface RecapAction {
  id: Id;
  description: string;
  dueDate: IsoDate;
  issue: string;
}

export interface SharedRecap {
  firmName: string;
  clientName: string;
  teamName: string;
  meetingName: string;
  date: IsoDate;
  facilitator: string;
  scribe: string;
  participants: string[];
  elapsedMs: Ms;
  plannedMs: Ms;
  playbookName: string;
  playbookVersion: number;
  note: string;
  /** The average and head count only. Who gave which score stays with the facilitator. */
  rating: { average: number; count: number } | null;
  messages: string;
  issues: RecapIssue[];
  actionsByOwner: { owner: string; actions: RecapAction[] }[];
  followUps: { id: Id; issue: string; label: string; detail: string; nextStep: string; reviewDate: IsoDate | null; bringBackBy: string }[];
  backlog: { id: Id; title: string }[];
}

const nameOf = (people: Person[], id: Id | null) => people.find((p) => p.id === id)?.name ?? "";

function decisionText(d: Decision | undefined, source: SharedSource): string {
  if (!d) return "";
  if (d.outcome === "resolved_by_other") {
    const other = source.decisions.find((x) => x.id === d.otherDecisionId);
    const issue = source.issues.find((i) => i.id === other?.issueId);
    return other ? `Resolved by the decision on "${issue?.title ?? "another issue"}": ${other.text}` : d.text;
  }
  return d.text;
}

export function buildSharedRecap(source: SharedSource, now: Ms): SharedRecap {
  const { session, people } = source;
  const worked = source.sessionIssues
    .filter((s) => s.sessionId === session.id)
    .sort((a, b) => a.openedAt - b.openedAt);
  const decisions = source.decisions.filter((d) => d.sessionId === session.id && d.withdrawnAt === null);
  const actions = source.actions.filter((a) => a.sessionId === session.id && a.status !== "withdrawn");
  const workedIds = new Set(worked.map((w) => w.issueId));
  const issueName = (id: Id) => {
    const w = worked.find((x) => x.issueId === id);
    return w?.realIssue.trim() || w?.title || "";
  };

  const owners = new Map<Id, RecapAction[]>();
  for (const a of [...actions].sort((x, y) => x.dueDate.localeCompare(y.dueDate) || x.createdAt - y.createdAt)) {
    const list = owners.get(a.ownerId) ?? [];
    list.push({ id: a.id, description: a.description, dueDate: a.dueDate, issue: issueName(a.issueId) });
    owners.set(a.ownerId, list);
  }

  return {
    firmName: source.firmName,
    clientName: source.client.name,
    teamName: source.team.name,
    meetingName: session.meetingName,
    date: session.date,
    facilitator: session.facilitator,
    scribe: nameOf(people, session.scribeId),
    participants: session.attendeeIds.map((id) => nameOf(people, id)).filter(Boolean),
    elapsedMs: elapsed(session.clock, now),
    plannedMs: session.clock.durationMs,
    playbookName: session.source.name,
    playbookVersion: session.source.version,
    note: "",
    rating: averageRating(session),
    messages: session.messages,
    issues: worked.map((w) => {
      const d = decisions.find((x) => x.id === w.decisionId);
      return {
        id: w.issueId,
        original: w.originalTitle,
        realIssue: w.realIssue,
        raisedBy: w.raisedBy,
        outcome: w.outcome,
        outcomeLabel: d?.followUp
          ? FOLLOW_UP_LABELS[d.followUp.kind]
          : w.outcome
            ? OUTCOME_LABELS[w.outcome]
            : "Discussed, not finished",
        decision: decisionText(d, source),
        communication: d?.communication ?? "",
      };
    }),
    actionsByOwner: [...owners]
      .map(([id, list]) => ({ owner: nameOf(people, id), actions: list }))
      .sort((a, b) => a.owner.localeCompare(b.owner)),
    followUps: decisions.flatMap((d) =>
      d.followUp
        ? [
            {
              id: d.id,
              issue: issueName(d.issueId),
              label: FOLLOW_UP_LABELS[d.followUp.kind],
              detail: d.followUp.detail,
              nextStep: d.followUp.nextStep,
              reviewDate: d.followUp.reviewDate,
              bringBackBy: nameOf(people, d.followUp.bringBackById),
            },
          ]
        : [],
    ),
    backlog: source.issues
      .filter((i) => i.status === "open" && i.horizon === "near" && !workedIds.has(i.id))
      .sort(byOrder)
      .map((i) => ({ id: i.id, title: i.title })),
  };
}

/** Editable recap wording. Edits sit on top of what was recorded and never replace it. */
export function applyRecapEdits(recap: SharedRecap, edits: Record<string, string>): SharedRecap {
  const pick = (key: string, value: string) => edits[key] ?? value;
  return {
    ...recap,
    note: pick("note", recap.note),
    messages: pick("messages", recap.messages),
    issues: recap.issues.map((i) => ({
      ...i,
      realIssue: pick(`issue.${i.id}.real`, i.realIssue),
      decision: pick(`issue.${i.id}.decision`, i.decision),
      communication: pick(`issue.${i.id}.communication`, i.communication),
    })),
    actionsByOwner: recap.actionsByOwner.map((g) => ({
      ...g,
      actions: g.actions.map((a) => ({ ...a, description: pick(`action.${a.id}`, a.description) })),
    })),
    followUps: recap.followUps.map((f) => ({ ...f, detail: pick(`follow.${f.id}`, f.detail) })),
    backlog: edits.hideBacklog === "yes" ? [] : recap.backlog,
  };
}

export function minutesText(ms: Ms): string {
  const minutes = Math.round(ms / 60_000);
  return minutes < 1 ? "Under 1 minute" : `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export const messageLines = (messages: string) => messages.split("\n").map((m) => m.trim()).filter(Boolean);
export const ratingText = (r: NonNullable<SharedRecap["rating"]>) =>
  `${r.average} out of 10, from ${r.count} ${r.count === 1 ? "person" : "people"}`;

export function recapToText(r: SharedRecap): string {
  const lines: string[] = [
    r.firmName,
    `${r.clientName}, ${r.teamName}`,
    `${r.meetingName}, ${formatDate(r.date, "long")}`,
    "",
    `Facilitator: ${r.facilitator || "Not recorded"}`,
  ];
  if (r.scribe) lines.push(`Scribe: ${r.scribe}`);
  lines.push(`Participants: ${r.participants.join(", ") || "None recorded"}`);
  lines.push(`Time: ${minutesText(r.elapsedMs)}`);
  if (r.rating) lines.push(`Meeting rating: ${ratingText(r.rating)}`);
  if (r.note.trim()) lines.push("", r.note.trim());
  lines.push("", "ISSUES ADDRESSED");
  if (r.issues.length === 0) lines.push("None");
  r.issues.forEach((i, n) => {
    lines.push("", `${n + 1}. ${i.realIssue.trim() || i.original}`);
    if (i.realIssue.trim() && i.realIssue.trim() !== i.original)
      lines.push(`   First raised as: ${i.original}${i.raisedBy ? ` (${i.raisedBy})` : ""}`);
    lines.push(`   Outcome: ${i.outcomeLabel}`);
    if (i.decision.trim()) lines.push(`   Decision: ${i.decision.trim()}`);
    if (i.communication.trim()) lines.push(`   To communicate: ${i.communication.trim()}`);
  });
  if (r.actionsByOwner.length) {
    lines.push("", "ACTIONS");
    for (const g of r.actionsByOwner) {
      lines.push("", g.owner);
      for (const a of g.actions) lines.push(`- ${a.description} (due ${formatDate(a.dueDate)})`);
    }
  }
  const messages = messageLines(r.messages);
  if (messages.length) {
    lines.push("", "MESSAGES TO SHARE");
    for (const m of messages) lines.push(`- ${m}`);
  }
  if (r.followUps.length) {
    lines.push("", "FOLLOW UP");
    for (const f of r.followUps) {
      const parts = [f.detail, f.nextStep && `Next step: ${f.nextStep}`, f.reviewDate && `Review ${formatDate(f.reviewDate)}`, f.bringBackBy && `${f.bringBackBy} will bring it back`];
      lines.push(`- ${f.issue} (${f.label}). ${parts.filter(Boolean).join(". ")}`);
    }
  }
  if (r.backlog.length) {
    lines.push("", "STILL ON THE ISSUES LIST, NOT DISCUSSED");
    for (const b of r.backlog) lines.push(`- ${b.title}`);
  }
  return lines.join("\n");
}

export interface AudienceIssue {
  id: Id;
  title: string;
  raisedBy: string;
}

export interface AudienceView {
  clientName: string;
  teamName: string;
  meetingName: string;
  current: (AudienceIssue & { realIssue: string; need: string; sharedNotes: string }) | null;
  priorities: (AudienceIssue & { rank: number; finished: boolean })[];
  candidates: AudienceIssue[];
  solutions: { id: Id; issue: string; decision: string; actions: { id: Id; text: string }[] }[];
}

export function buildAudienceView(source: SharedSource): AudienceView {
  const { session, people, issues } = source;
  const pick = (i: Issue): AudienceIssue => ({ id: i.id, title: i.title, raisedBy: nameOf(people, i.submitterId) });
  const mine = source.sessionIssues.filter((s) => s.sessionId === session.id);
  const finished = new Set(mine.filter((s) => s.outcome).map((s) => s.issueId));
  const current = mine.find((s) => s.issueId === session.currentIssueId);
  return {
    clientName: source.client.name,
    teamName: source.team.name,
    meetingName: session.meetingName,
    current: current
      ? {
          id: current.issueId,
          title: current.originalTitle,
          raisedBy: current.raisedBy,
          realIssue: current.realIssue,
          need: current.need,
          sharedNotes: current.sharedNotes,
        }
      : null,
    priorities: session.priorities.flatMap((id, n) => {
      const i = issues.find((x) => x.id === id);
      return i ? [{ ...pick(i), rank: n + 1, finished: finished.has(i.id) }] : [];
    }),
    candidates: issues
      .filter((i) => i.status === "open" && !finished.has(i.id))
      .sort((a, b) => (a.horizon === b.horizon ? byOrder(a, b) : a.horizon === "near" ? -1 : 1))
      .map(pick),
    solutions: mine
      .filter((s) => s.outcome)
      .map((s) => ({
        id: s.issueId,
        issue: s.realIssue.trim() || s.title,
        decision: decisionText(source.decisions.find((d) => d.id === s.decisionId), source),
        actions: source.actions
          .filter((a) => a.decisionId === s.decisionId && a.status !== "withdrawn")
          .map((a) => ({
            id: a.id,
            text: `${nameOf(people, a.ownerId)}: ${a.description}, by ${formatDate(a.dueDate)}`,
          })),
      })),
  };
}

export const defaultDueDate = (session: Session) => addDays(session.date, session.content.timing.actionDueDays);
