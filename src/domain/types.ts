export type Id = string;
/** Calendar date in the team's local calendar, YYYY-MM-DD. */
export type IsoDate = string;
export type Ms = number;

export type StageKey = "identify" | "discuss" | "solve";

export interface StageDefinition {
  key: StageKey;
  label: string;
  question: string;
  guidance: string;
  prompts: string[];
}

/** Meeting vocabulary. Kept apart from firm identity and from facilitation copy. */
export interface Terminology {
  block: string;
  realIssue: string;
  tangent: string;
  quarterlyPriority: string;
}

/** Reusable structure and wording only. Nothing here may ever hold meeting content. */
export interface PlaybookContent {
  terms: Terminology;
  prioritize: { question: string; optionalPrompt: string };
  stages: StageDefinition[];
  solveCheck: string;
  timing: { durationMin: number; warningMin: number; actionDueDays: number };
}

export interface Firm {
  id: Id;
  name: string;
  productLabel: string;
  defaultFacilitator: string;
  defaultPlaybookId: Id;
}

export interface Playbook {
  id: Id;
  firmId: Id;
  name: string;
  description: string;
  shipped: boolean;
  version: number;
  updatedAt: Ms;
  content: PlaybookContent;
}

export interface Client {
  id: Id;
  firmId: Id;
  name: string;
  demo: boolean;
  createdAt: Ms;
}

export interface PlaybookSource {
  playbookId: Id;
  name: string;
  version: number;
}

export interface TeamSettings {
  meetingName: string;
  facilitator: string;
  timeZone: string;
  source: PlaybookSource;
  /** The team's own copy. Edits never flow back to the firm library. */
  content: PlaybookContent;
}

export interface Team {
  id: Id;
  clientId: Id;
  name: string;
  demo: boolean;
  createdAt: Ms;
  archivedAt: Ms | null;
  settings: TeamSettings;
}

/** Every record below belongs to exactly one client and one team. */
export interface Scoped {
  id: Id;
  clientId: Id;
  teamId: Id;
}

/** A person in the room. Deliberately not a login or an authenticated user. */
export interface Person extends Scoped {
  name: string;
  role: string;
  active: boolean;
  createdAt: Ms;
}

export type Horizon = "near" | "long";
export type IssueStatus = "open" | "solved" | "dropped" | "archived";
export const ISSUE_SOURCES = [
  "Metric",
  "Quarterly priority",
  "Headline",
  "Missed commitment",
  "Team feedback",
  "Opportunity",
  "Other",
] as const;

/** One person's score for the meeting. The reason matters most when the score is low. */
export interface Rating {
  score: number;
  reason: string;
}

export type FollowUpKind = "research" | "escalated" | "deferred" | "rock";

export interface FollowUp {
  kind: FollowUpKind;
  detail: string;
  nextStep: string;
  reviewDate: IsoDate | null;
  bringBackById: Id | null;
  sessionId: Id;
}

export interface Issue extends Scoped {
  title: string;
  /** Wording as first submitted. Never overwritten. */
  originalTitle: string;
  realIssue: string;
  horizon: Horizon;
  status: IssueStatus;
  order: number;
  context: string;
  desiredOutcome: string;
  source: string;
  category: string;
  tags: string[];
  submitterId: Id | null;
  ownerId: Id | null;
  date: IsoDate | null;
  followUp: FollowUp | null;
  closedReason: string;
  resolvedByDecisionId: Id | null;
  createdAt: Ms;
  closedAt: Ms | null;
  createdInSessionId: Id | null;
}

export type InboxStatus = "waiting" | "later" | "added" | "combined" | "dismissed" | "sent";

/** A raw submission. Facilitator only: it may hold words nobody meant for the room. */
export interface InboxItem extends Scoped {
  /** Exactly as received. Never overwritten and never shown to the room. */
  text: string;
  /** Working wording. This is what goes on the Issues List. */
  title: string;
  /** The name as given, kept even when it matches nobody on the roster. */
  senderName: string;
  submitterId: Id | null;
  source: string;
  horizon: Horizon;
  status: InboxStatus;
  order: number;
  receivedAt: Ms;
  handledAt: Ms | null;
  /** Why it was dismissed, or where it was sent. */
  handledNote: string;
  /** The inbox item this one was combined into. */
  intoItemId: Id | null;
  /** The issue it became or was combined into. */
  issueId: Id | null;
}

export type RelationshipKind = "related" | "tangent" | "split" | "resolved_by" | "from_action";

/** fromId is the source. For "from_action" it is an action id; otherwise both ends are issues. */
export interface Relationship extends Scoped {
  kind: RelationshipKind;
  fromId: Id;
  toId: Id;
  createdAt: Ms;
}

export type StageTimes = Record<StageKey, Ms>;

export interface SessionClock {
  durationMs: Ms;
  accumulatedMs: Ms;
  runningSince: Ms | null;
  focus: { issueId: Id; stage: StageKey } | null;
  /** Closed time per issue and stage, excluding the interval since runningSince. */
  spent: Record<Id, StageTimes>;
}

export type SessionPhase = "prioritize" | "work" | "related" | "wrapup";
export type SessionStatus = "active" | "finalized";
export type Priorities = [Id | null, Id | null, Id | null];

export interface Session extends Scoped {
  status: SessionStatus;
  meetingName: string;
  date: IsoDate;
  facilitator: string;
  scribeId: Id | null;
  attendeeIds: Id[];
  /** Effective settings frozen at the start of this session. */
  source: PlaybookSource;
  content: PlaybookContent;
  phase: SessionPhase;
  round: number;
  priorities: Priorities;
  currentIssueId: Id | null;
  lastDecisionId: Id | null;
  clock: SessionClock;
  recapEdits: Record<string, string>;
  /** Scores by person id. Clients see the average only. */
  ratings: Record<Id, Rating>;
  /** What people outside the room should hear, one message per line. */
  messages: string;
  createdAt: Ms;
  finalizedAt: Ms | null;
}

export const NEEDS = ["Share information", "Get input", "Make a decision", "Solve a problem"] as const;

export type OutcomeKind =
  | "solved_decision"
  | "solved_actions"
  | "more_info"
  | "follow_up"
  | "not_relevant"
  | "resolved_by_other";

export interface ActionDraft {
  key: Id;
  description: string;
  ownerId: Id | null;
  dueDate: IsoDate | "";
}

export interface SolveDraft {
  /** Stable key for one confirmation. Repeated clicks and stale tabs reuse it. */
  commitId: Id;
  outcome: OutcomeKind | null;
  decision: string;
  communication: string;
  actions: ActionDraft[];
  followUpKind: Exclude<FollowUpKind, "research">;
  detail: string;
  nextStep: string;
  reviewDate: IsoDate | "";
  bringBackById: Id | null;
  otherDecisionId: Id | null;
}

/** One issue as it was worked in one session. */
export interface SessionIssue extends Scoped {
  sessionId: Id;
  issueId: Id;
  originalTitle: string;
  title: string;
  raisedBy: string;
  realIssue: string;
  need: string;
  sharedNotes: string;
  stage: StageKey;
  draft: SolveDraft;
  outcome: OutcomeKind | null;
  decisionId: Id | null;
  openedAt: Ms;
}

export interface Decision extends Scoped {
  sessionId: Id;
  issueId: Id;
  outcome: OutcomeKind;
  text: string;
  communication: string;
  followUp: FollowUp | null;
  otherDecisionId: Id | null;
  withdrawnAt: Ms | null;
  createdAt: Ms;
}

export type ActionStatus = "open" | "done" | "withdrawn";

export interface Action extends Scoped {
  sessionId: Id;
  issueId: Id;
  decisionId: Id;
  description: string;
  ownerId: Id;
  dueDate: IsoDate;
  status: ActionStatus;
  createdAt: Ms;
  completedAt: Ms | null;
}

/** Advisor-only text. Stored apart so shared projections cannot receive it by accident. */
export interface AdvisorNote extends Scoped {
  sessionId: Id;
  issueId: Id | null;
  text: string;
  updatedAt: Ms;
}

export interface RecapRevision extends Scoped {
  sessionId: Id;
  number: number;
  edits: Record<string, string>;
  createdAt: Ms;
}
