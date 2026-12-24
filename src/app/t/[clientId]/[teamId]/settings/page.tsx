"use client";

import { useState } from "react";
import { useGo } from "@/components/app-gate";
import { PlaybookEditor } from "@/components/playbook-editor";
import { Button } from "@/components/ui/button";
import { Card, Field, Input, Select } from "@/components/ui/field";
import { repository, useLive, useToday, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import { backupFileName } from "@/storage/backup";

const load = () => repository.home();

export default function SettingsPage() {
  const { w, repo } = useWorkspace();
  const { data } = useLive("home", load);
  const go = useGo();
  const today = useToday();
  const { settings } = w.team;
  const [chosen, setChosen] = useState(settings.source.playbookId);
  const [confirming, setConfirming] = useState(false);
  const library = data?.playbooks.find((p) => p.id === settings.source.playbookId);
  const newer = library && library.version > settings.source.version;
  const save = async (fn: () => Promise<unknown>, done: string) => {
    const ok = await saves.perform(async () => {
      await fn();
      return true;
    });
    if (ok) announce(done);
  };

  const download = async () => {
    if (!(await saves.flush())) return announce("Some text is not saved yet. Choose Retry before making a backup.", "alert");
    const backup = await saves.perform(() => repo.backup());
    if (!backup) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName(backup, today);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    announce("Backup downloaded.");
  };

  return (
    <main className="mx-auto w-full max-w-4xl space-y-6 px-5 py-6">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <Card>
        <h2 className="mb-4 text-lg font-semibold">Names and defaults</h2>
        <form
          key={`${w.client.name}|${w.team.name}|${settings.meetingName}|${settings.facilitator}|${settings.timeZone}`}
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const get = (k: string) => String(form.get(k) ?? "").trim();
            void save(async () => {
              await repo.updateSettings({ meetingName: get("meeting"), facilitator: get("facilitator"), timeZone: get("zone") });
              if (get("team") !== w.team.name) await repo.renameTeam(get("team"));
              if (get("client") !== w.client.name) await repository.renameClient(w.client.id, get("client"));
            }, "Settings saved.");
          }}
        >
          <Field id="set-c" label="Client name" hint="Shared by all of this client's teams.">{(a) => <Input {...a} name="client" required defaultValue={w.client.name} />}</Field>
          <Field id="set-t" label="Team name">{(a) => <Input {...a} name="team" required defaultValue={w.team.name} />}</Field>
          <Field id="set-m" label="Meeting name">{(a) => <Input {...a} name="meeting" required defaultValue={settings.meetingName} />}</Field>
          <Field id="set-f" label="Usual facilitator">{(a) => <Input {...a} name="facilitator" defaultValue={settings.facilitator} />}</Field>
          <Field id="set-z" label="Time zone" hint="Sets the local date for due and overdue items.">
            {(a) => (
              <Select {...a} name="zone" defaultValue={settings.timeZone}>
                {[...new Set([settings.timeZone, ...Intl.supportedValuesOf("timeZone")])].map((z) => <option key={z}>{z}</option>)}
              </Select>
            )}
          </Field>
          <div className="self-end sm:col-span-2"><Button type="submit" variant="primary">Save</Button></div>
        </form>
      </Card>

      <Roster />

      <Card>
        <h2 className="text-lg font-semibold">Playbook</h2>
        <p className="mt-1 text-muted">
          This team works from its own copy of {settings.source.name}, version {settings.source.version}.
          {newer && <strong className="text-ink"> Version {library.version} is available in your library.</strong>}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field id="set-pb" label="Apply a playbook from the library" className="min-w-64">
            {(a) => (
              <Select {...a} value={chosen} onChange={(e) => { setChosen(e.target.value); setConfirming(false); }}>
                {data?.playbooks.map((p) => <option key={p.id} value={p.id}>{p.name} (version {p.version})</option>)}
              </Select>
            )}
          </Field>
          {confirming ? (
            <>
              <Button
                variant="danger"
                onClick={async () => {
                  await save(() => repo.applyPlaybook(chosen), "Playbook applied to future sessions.");
                  setConfirming(false);
                }}
              >
                Replace this team&apos;s wording
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
            </>
          ) : (
            <Button onClick={() => setConfirming(true)}>Apply to future sessions</Button>
          )}
        </div>
        {confirming && <p className="mt-2 text-sm text-warn">This replaces changes made below. Finished and unfinished sessions keep the wording they started with.</p>}
        <details className="mt-5 border-t border-line pt-4">
          <summary className="font-medium">Adjust wording and defaults for this team</summary>
          <div className="mt-4">
            <PlaybookEditor key={JSON.stringify(settings.content)} content={settings.content} saveLabel="Save for this team" onSave={(content) => void save(() => repo.updateSettings({ content }), "Saved for this team's future sessions.")} />
          </div>
        </details>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Back up this team</h2>
        <p className="mt-1 mb-4 text-muted">
          Downloads everything for this team as one file. To bring it back, choose Restore a backup on the home screen. The
          file includes your private notes and raw inbox messages and is not encrypted, so do not share it.
        </p>
        <Button onClick={() => void download()}>Download backup</Button>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Archive this team</h2>
        <p className="mt-1 mb-4 text-muted">It leaves your client list but keeps every record. Restore it any time from the home screen.</p>
        <Button onClick={() => void go("/", () => save(() => repo.setArchived(true), "Team archived."))}>Archive team</Button>
      </Card>
    </main>
  );
}

function Roster() {
  const { w, repo } = useWorkspace();
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  return (
    <Card>
      <h2 className="text-lg font-semibold">People</h2>
      <p className="mb-4 text-sm text-muted">People on this team can raise issues and own actions. They are names only, not logins.</p>
      {w.people.length > 0 && (
        <ul className="mb-4 space-y-2">
          {w.people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <Input aria-label={`Name of ${p.name}`} className="w-52" defaultValue={p.name} disabled={!p.active} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && void saves.perform(() => repo.updatePerson(p.id, { name: e.target.value.trim() }))} />
              <Input aria-label={`Role of ${p.name}`} placeholder="Role" className="w-56" defaultValue={p.role} disabled={!p.active} onBlur={(e) => e.target.value !== p.role && void saves.perform(() => repo.updatePerson(p.id, { role: e.target.value.trim() }))} />
              <Button size="sm" variant="ghost" aria-label={p.active ? `Remove ${p.name} from the roster` : `Put ${p.name} back on the roster`} onClick={() => void saves.perform(() => repo.updatePerson(p.id, { active: !p.active }))}>
                {p.active ? "Remove" : "Restore"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await saves.perform(() => repo.addPerson(name, role))) {
            setName("");
            setRole("");
          }
        }}
      >
        <Input aria-label="New person's name" placeholder="Name" required className="w-52" value={name} onChange={(e) => setName(e.target.value)} />
        <Input aria-label="New person's role" placeholder="Role (optional)" className="w-56" value={role} onChange={(e) => setRole(e.target.value)} />
        <Button type="submit">Add person</Button>
      </form>
    </Card>
  );
}
