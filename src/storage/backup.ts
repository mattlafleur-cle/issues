import { RuleError } from "@/domain/errors";
import type { Client, Team } from "@/domain/types";
import { SCOPED_TABLES, type ScopedTable, type Tables } from "./adapter";
import { DB_VERSION } from "./idb";

/** One team's whole workspace. Includes advisor notes and raw submissions, so it is private. */
export interface Backup {
  format: "maple-creek-ids-backup";
  /** The DB_VERSION it was made with. When that rises, upgrade older files in parseBackup. */
  version: number;
  exportedAt: number;
  client: Client;
  team: Team;
  tables: { [K in ScopedTable]: Tables[K][] };
}

export const BACKUP_FORMAT = "maple-creek-ids-backup";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const hasText = (v: unknown) => typeof v === "string" && v.trim() !== "";

/** Reads a backup file and refuses anything incomplete or holding another team's records. */
export function parseBackup(raw: string): Backup {
  const damaged = new RuleError("This backup file is damaged or incomplete. Nothing was changed.");
  let file: unknown;
  try {
    file = JSON.parse(raw);
  } catch {
    throw new RuleError("This is not a backup file from this app.");
  }
  if (!isObject(file) || file.format !== BACKUP_FORMAT) throw new RuleError("This is not a backup file from this app.");
  if (typeof file.version !== "number") throw damaged;
  if (file.version > DB_VERSION) throw new RuleError("This backup was made by a newer version of the app. Update the app first.");
  if (file.version < 3) throw damaged;
  const { client, team, tables } = file;
  if (!Number.isFinite(file.exportedAt) || !isObject(client) || !isObject(team) || !isObject(tables)) throw damaged;
  if (![client.id, client.name, team.id, team.name].every(hasText) || team.clientId !== client.id || !isObject(team.settings)) throw damaged;
  for (const name of SCOPED_TABLES) {
    const records = tables[name];
    if (!Array.isArray(records)) throw damaged;
    if (!records.every((r) => isObject(r) && hasText(r.id) && r.clientId === client.id && r.teamId === team.id)) throw damaged;
    if (new Set(records.map((r) => r.id)).size !== records.length) throw damaged;
  }
  return file as unknown as Backup;
}

export const backupFileName = (b: Backup, date: string) =>
  `${[b.client.name, b.team.name].map((s) => s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "team").join("_")}_${date}.json`;
