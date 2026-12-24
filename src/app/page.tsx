"use client";

import { Plus, RotateCcw, Search, Upload } from "lucide-react";
import { useId, useState } from "react";
import { GoLink, useGo } from "@/components/app-gate";
import { RestoreDialog } from "@/components/restore-dialog";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonStyles } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Card, Empty, Field, Input, Select, Textarea } from "@/components/ui/field";
import { formatRemaining, isRunning, remaining } from "@/domain/clock";
import { formatDate, localDate } from "@/domain/dates";
import { isOverdue, isReviewDue } from "@/domain/rules";
import type { Client, Playbook } from "@/domain/types";
import { repository, useLive, useNow } from "@/lib/data";
import { announce, saves } from "@/lib/saves";

type Home = Awaited<ReturnType<typeof repository.home>>;
type TeamRow = Home["teams"][number];

const loadHome = () => repository.home();
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function HomePage() {
  const { data, error } = useLive("home", loadHome);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<"client" | "reset" | "restore" | Client | null>(null);
  if (error) return <p className="p-10">Your clients could not be loaded. Reload the page to try again.</p>;
  if (!data) return <p className="p-10 text-muted">Loading...</p>;

  const q = query.trim().toLowerCase();
  const groups = data.clients
    .map((client) => ({
      client,
      teams: data.teams
        .filter((t) => t.team.clientId === client.id && (showArchived || !t.team.archivedAt))
        .filter((t) => !q || client.name.toLowerCase().includes(q) || t.team.name.toLowerCase().includes(q))
        .sort((a, b) => a.team.name.localeCompare(b.team.name)),
    }))
    .filter((g) => g.teams.length || (!q && !data.teams.some((t) => t.team.clientId === g.client.id)) || (!q && showArchived));
  const hasDemo = data.clients.some((c) => c.demo);
  const loadDemo = async () => {
    const done = await saves.perform(async () => {
      await repository.resetDemo();
      return true;
    });
    if (done) announce(hasDemo ? "Demo workspaces are back to their starting point." : "Demo workspaces added.");
    setDialog(null);
  };

  return (
    <>
      <SiteHeader label={data.firm.productLabel}>
        <GoLink href="/playbooks" className="font-medium underline-offset-4 hover:underline">
          Playbooks
        </GoLink>
      </SiteHeader>
      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
        <div className="flex flex-wrap items-end gap-3">
          <h1 className="mr-auto text-3xl font-semibold">Clients</h1>
          {data.clients.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted" />
              <Input aria-label="Search clients and teams" placeholder="Search clients and teams" className="w-64 pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
          <Button variant="primary" onClick={() => setDialog("client")}>
            <Plus /> New client
          </Button>
        </div>

        {data.clients.length === 0 ? (
          <Empty title="No clients yet">
            <p>Add your first client, or load two fictional companies to try the full workflow.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button variant="primary" onClick={() => setDialog("client")}>
                <Plus /> New client
              </Button>
              <Button onClick={() => void loadDemo()}>Load demo workspaces</Button>
            </div>
          </Empty>
        ) : (
          groups.length === 0 && <Empty title="No client or team matches that search" />
        )}

        {groups.map(({ client, teams }) => (
          <Card key={client.id} className="p-0" aria-label={client.name}>
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
              <h2 className="text-lg font-semibold">{client.name}</h2>
              {client.demo && <Badge>Demo</Badge>}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setDialog(client)}>
                <Plus /> Add team
              </Button>
            </div>
            <ul className="divide-y divide-line">
              {teams.map((t) => (
                <TeamLine key={t.team.id} row={t} />
              ))}
              {teams.length === 0 && <li className="px-5 py-4 text-muted">No active teams.</li>}
            </ul>
          </Card>
        ))}

        <footer className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-5 text-sm text-muted">
          <p className="max-w-2xl">
            Everything is stored in this browser on this computer. Clearing site data deletes it unless you have a backup, and anyone who
            can use this browser can read it. Do not enter real client information.
          </p>
          <div className="ml-auto flex flex-wrap items-center gap-4">
            <label className="flex min-h-9 items-center gap-2">
              <input type="checkbox" className="size-4" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              Show archived teams
            </label>
            <Button size="sm" onClick={() => setDialog("restore")}>
              <Upload /> Restore a backup
            </Button>
            {data.clients.length > 0 && (
              <Button size="sm" onClick={() => (hasDemo ? setDialog("reset") : void loadDemo())}>
                <RotateCcw /> {hasDemo ? "Reset demos" : "Load demo workspaces"}
              </Button>
            )}
          </div>
        </footer>
      </main>

      {dialog === "restore" && <RestoreDialog teamIds={data.teams.map((t) => t.team.id)} onClose={() => setDialog(null)} />}
      <Dialog open={dialog === "reset"} onOpenChange={() => setDialog(null)} title="Reset the demo workspaces?" description="The three seeded demo teams return to their starting point. Your own clients and any team you added yourself are not touched.">
        <div className="flex justify-end gap-3">
          <Button onClick={() => setDialog(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => void loadDemo()}>
            Reset demos
          </Button>
        </div>
      </Dialog>
      <Dialog open={dialog === "client"} onOpenChange={() => setDialog(null)} title="New client" description="A clean workspace with your playbook and nothing else.">
        <WorkspaceForm playbooks={data.playbooks} defaultPlaybook={data.firm.defaultPlaybookId} />
      </Dialog>
      <Dialog open={dialog !== null && typeof dialog === "object"} onOpenChange={() => setDialog(null)} title={dialog && typeof dialog === "object" ? `Add a team to ${dialog.name}` : ""}>
        {dialog && typeof dialog === "object" && <WorkspaceForm client={dialog} playbooks={data.playbooks} defaultPlaybook={data.firm.defaultPlaybookId} />}
      </Dialog>
    </>
  );
}

function TeamLine({ row }: { row: TeamRow }) {
  const { team, sessions, issues, actions } = row;
  const now = useNow();
  const go = useGo();
  const today = localDate(now, team.settings.timeZone);
  const base = `/t/${team.clientId}/${team.id}`;
  const unfinished = sessions.find((s) => s.status === "active");
  const last = sessions.filter((s) => s.finalizedAt).sort((a, b) => b.finalizedAt! - a.finalizedAt!)[0];
  const overdue = actions.filter((a) => isOverdue(a, today)).length;
  const due = issues.filter((i) => isReviewDue(i, today)).length;
  const open = issues.filter((i) => i.status === "open").length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const next = unfinished
    ? { text: "Pick up the unfinished session", href: `${base}/session` }
    : overdue
      ? { text: `Check ${plural(overdue, "overdue action", "overdue actions")}`, href: `${base}/actions?show=overdue` }
      : due
        ? { text: `Review ${plural(due, "issue due back", "issues due back")}`, href: `${base}/issues` }
        : open
          ? { text: `Start with ${plural(open, "open issue", "open issues")}`, href: `${base}/session` }
          : { text: "Add the first issue", href: `${base}/issues` };

  if (team.archivedAt)
    return (
      <li className="flex flex-wrap items-center gap-4 px-5 py-4">
        <span className="font-medium">{team.name}</span>
        <Badge>Archived</Badge>
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => void saves.perform(() => repository.team(team.clientId, team.id).setArchived(false))}
        >
          Restore team
        </Button>
      </li>
    );
  return (
    <li className="grid items-center gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[1.4fr_1.2fr_1.6fr_auto]">
      <GoLink href={`${base}/issues`} className="font-medium underline-offset-4 hover:underline">
        {team.name}
      </GoLink>
      <p className="text-sm text-muted">{last ? `Last session ${formatDate(last.date)}` : "No sessions yet"}</p>
      <p className="text-sm">
        {unfinished ? (
          <Badge tone="warn">
            {isRunning(unfinished.clock) ? "Running" : "Paused"}, {formatRemaining(remaining(unfinished.clock, now))}{" "}
            {remaining(unfinished.clock, now) > 0 ? "left" : "over"}
          </Badge>
        ) : (
          <GoLink href={next.href} className="underline underline-offset-4">
            {next.text}
          </GoLink>
        )}
      </p>
      <Button variant={unfinished ? "primary" : "soft"} className="min-w-32" onClick={() => void go(`${base}/session`)}>
        {unfinished ? "Resume" : "Start"} {team.settings.content.terms.block}
        <span className="sr-only"> for {team.name}</span>
      </Button>
    </li>
  );
}

function WorkspaceForm({ client, playbooks, defaultPlaybook }: { client?: Client; playbooks: Playbook[]; defaultPlaybook: string }) {
  const id = useId();
  const go = useGo();
  const [busy, setBusy] = useState(false);
  const [playbookId, setPlaybookId] = useState(defaultPlaybook);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        const form = new FormData(e.currentTarget);
        const get = (k: string) => String(form.get(k) ?? "");
        const team = await saves.perform(async () =>
          client
            ? repository.addTeam(client.id, get("team"), playbookId, localZone())
            : (
                await repository.createClient({
                  clientName: get("client"),
                  teamName: get("team"),
                  playbookId,
                  roster: get("roster").split(/[\n,]/),
                  timeZone: localZone(),
                })
              ).team,
        );
        setBusy(false);
        if (team) void go(`/t/${team.clientId}/${team.id}/issues`);
      }}
    >
      {!client && (
        <Field id={`${id}-c`} label="Client name">
          {(a) => <Input {...a} name="client" required autoComplete="off" />}
        </Field>
      )}
      <Field id={`${id}-t`} label={client ? "Team name" : "First team name"}>
        {(a) => <Input {...a} name="team" required autoComplete="off" />}
      </Field>
      <Field id={`${id}-p`} label="Playbook" hint={playbooks.find((p) => p.id === playbookId)?.description}>
        {(a) => (
          <Select {...a} value={playbookId} onChange={(e) => setPlaybookId(e.target.value)}>
            {playbooks.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {!client && (
        <Field id={`${id}-r`} label="People (optional)" hint="One name per line. You can also add people during the meeting.">
          {(a) => <Textarea {...a} name="roster" />}
        </Field>
      )}
      <div className="flex justify-end">
        <button type="submit" disabled={busy} className={buttonStyles({ variant: "primary" })}>
          {client ? "Add team" : "Create client"}
        </button>
      </div>
    </form>
  );
}
