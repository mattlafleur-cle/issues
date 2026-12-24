import type {
  Action,
  AdvisorNote,
  Client,
  Decision,
  Firm,
  Id,
  InboxItem,
  Issue,
  Person,
  Playbook,
  RecapRevision,
  Relationship,
  Session,
  SessionIssue,
  Team,
} from "@/domain/types";
import type { SharedRecap } from "@/domain/projection";
import type { PlaybookContent, PlaybookSource, Scoped } from "@/domain/types";

/** What was agreed when the session was finalized. Written once with add, never put. */
export interface SessionSnapshot extends Scoped {
  recap: SharedRecap;
  content: PlaybookContent;
  source: PlaybookSource;
  finalizedAt: number;
}

export interface Tables {
  firms: Firm;
  playbooks: Playbook;
  clients: Client;
  teams: Team;
  people: Person;
  issues: Issue;
  inbox: InboxItem;
  relationships: Relationship;
  sessions: Session;
  sessionIssues: SessionIssue;
  decisions: Decision;
  actions: Action;
  advisorNotes: AdvisorNote;
  snapshots: SessionSnapshot;
  recapRevisions: RecapRevision;
}

export type TableName = keyof Tables;
export type ScopedTable = { [K in TableName]: Tables[K] extends Scoped ? K : never }[TableName];

export const SCOPED_TABLES: ScopedTable[] = [
  "people",
  "issues",
  "inbox",
  "relationships",
  "sessions",
  "sessionIssues",
  "decisions",
  "actions",
  "advisorNotes",
  "snapshots",
  "recapRevisions",
];
export const ALL_TABLES: TableName[] = ["firms", "playbooks", "clients", "teams", ...SCOPED_TABLES];

export interface Tx {
  get<K extends TableName>(table: K, id: Id): Promise<Tables[K] | undefined>;
  all<K extends TableName>(table: K): Promise<Tables[K][]>;
  byTeam<K extends ScopedTable>(table: K, teamId: Id): Promise<Tables[K][]>;
  put<K extends TableName>(table: K, value: Tables[K]): Promise<void>;
  /** Fails if the id already exists. */
  add<K extends TableName>(table: K, value: Tables[K]): Promise<void>;
  remove(table: TableName, id: Id): Promise<void>;
}

/** Swap this for a hosted implementation in a later milestone. */
export interface StorageAdapter {
  /** Runs all work in one transaction. If fn throws, nothing is saved. */
  run<T>(mode: "read" | "write", fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
