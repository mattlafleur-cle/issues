"use client";

import { useState } from "react";
import { formatDate, localDate } from "@/domain/dates";
import { repository } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import { parseBackup, type Backup } from "@/storage/backup";
import { useGo } from "./app-gate";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Field, Input } from "./ui/field";

/** Loads one team from a file. Replacing a team that is still here takes a second, explicit choice. */
export function RestoreDialog({ teamIds, onClose }: { teamIds: string[]; onClose: () => void }) {
  const go = useGo();
  const [backup, setBackup] = useState<Backup | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const replacing = !!backup && teamIds.includes(backup.team.id);

  const choose = async (file: File | undefined) => {
    setBackup(null);
    setError("");
    if (!file) return;
    try {
      setBackup(parseBackup(await file.text()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file could not be read.");
    }
  };
  const restore = async () => {
    if (!backup) return;
    setBusy(true);
    const ok = await saves.perform(async () => {
      await repository.restoreTeam(backup, { replace: replacing });
      return true;
    });
    setBusy(false);
    if (!ok) return;
    announce("Workspace restored.");
    onClose();
    void go(`/t/${backup.client.id}/${backup.team.id}/issues`);
  };

  return (
    <Dialog open onOpenChange={onClose} title="Restore from a backup" description="Brings back one team from a file you downloaded in its Settings.">
      <div className="space-y-4">
        <Field id="restore-file" label="Backup file" error={error}>
          {(a) => <Input {...a} type="file" accept=".json,application/json" onChange={(e) => void choose(e.target.files?.[0])} />}
        </Field>
        {backup && (
          <div className="rounded-lg bg-paper px-4 py-3">
            <p className="font-medium">{backup.client.name} / {backup.team.name}</p>
            <p className="text-sm text-muted">
              Saved {formatDate(localDate(backup.exportedAt, backup.team.settings.timeZone))}. Issues: {backup.tables.issues.length}. Sessions: {backup.tables.sessions.length}. Actions: {backup.tables.actions.length}.
            </p>
          </div>
        )}
        {replacing && (
          <p className="text-warn">This team is already here. Restoring replaces everything in it now, including work done since the backup. Other teams are not touched.</p>
        )}
        <div className="flex justify-end gap-3">
          <Button onClick={onClose}>Cancel</Button>
          <Button key={String(replacing)} variant={replacing ? "danger" : "primary"} disabled={!backup || busy} onClick={() => void restore()}>
            {replacing ? "Replace this team" : "Restore team"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
