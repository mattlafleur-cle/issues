"use client";

import { ArrowDown, ArrowUp, Clock, GripVertical, RotateCcw, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { InboxDialog } from "@/components/inbox-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Card, Empty, Field, Input, Select, Textarea } from "@/components/ui/field";
import { daysBetween, formatDate, localDate } from "@/domain/dates";
import { byInboxOrder, INBOX_SORTS, isPending, sortInbox, type InboxSort } from "@/domain/inbox";
import { byOrder, sourceLabel } from "@/domain/rules";
import { ISSUE_SOURCES, type Id, type InboxItem } from "@/domain/types";
import { useInbox, useToday, useWorkspace } from "@/lib/data";
import { announce, saves } from "@/lib/saves";
import type { Inbox } from "@/storage/repository";

type View = "waiting" | "later" | "handled";
type Ask = { kind: "combine" | "send" | "dismiss"; ids: Id[] };

export default function InboxPage() {
  const inbox = useInbox();
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-5 py-6">
      {inbox ? <Tray inbox={inbox} /> : <p className="text-muted">Opening the inbox...</p>}
    </main>
  );
}

function Tray({ inbox }: { inbox: Inbox }) {
  const { w, repo, nameOf } = useWorkspace();
  const today = useToday();
  const { terms } = w.team.settings.content;
  const [view, setView] = useState<View>("waiting");
  const [sort, setSort] = useState<InboxSort>("manual");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<Id>>(new Set());
  const [editing, setEditing] = useState<Id | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [dragged, setDragged] = useState<Id | null>(null);
  const [over, setOver] = useState<Id | null>(null);

  const sender = (i: InboxItem) => nameOf(i.submitterId) || i.senderName;
  const q = query.trim().toLowerCase();
  const inView = inbox.items.filter((i) => (view === "handled" ? !isPending(i) : i.status === view));
  const matching = inView.filter((i) => !q || [i.title, i.text, sender(i), i.senderName, sourceLabel(i.source, terms)].join(" ").toLowerCase().includes(q));
  const shown =
    view === "handled"
      ? matching.sort((a, b) => (b.handledAt ?? 0) - (a.handledAt ?? 0))
      : sortInbox(matching, sort, (i, by) => (by === "person" ? sender(i) : sourceLabel(i.source, terms)));
  const chosen = shown.filter((i) => picked.has(i.id)).map((i) => i.id);
  const count = (v: "waiting" | "later") => inbox.items.filter((i) => i.status === v).length;
  const edited = inbox.items.find((i) => i.id === editing && isPending(i));

  const act = async (run: () => Promise<unknown>, done: string) => {
    const ok = await saves.perform(async () => {
      await run();
      return true;
    });
    if (!ok) return;
    announce(done);
    setPicked(new Set());
    setAsk(null);
  };
  const add = (ids: Id[]) => act(() => repo.acceptInbox(ids), ids.length === 1 ? "Added to the Issues List." : `${ids.length} added to the Issues List.`);
  const aside = (ids: Id[], on: boolean) => act(() => repo.setInboxAside(ids, on), on ? "Set aside." : "Back in the waiting list.");
  const toggle = (id: Id) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const move = (id: Id, to: number) => {
    const ids = shown.map((i) => i.id).filter((x) => x !== id);
    ids.splice(to, 0, id);
    void saves.perform(() => repo.reorderInbox(ids));
    announce(`Moved to position ${to + 1} of ${shown.length}.`);
  };

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Inbox</h1>
        <Input aria-label="Search the inbox" placeholder="Search the inbox" className="w-48" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Show" className="w-44" value={view} onChange={(e) => { setView(e.target.value as View); setPicked(new Set()); }}>
          <option value="waiting">Waiting ({count("waiting")})</option>
          <option value="later">Set aside ({count("later")})</option>
          <option value="handled">Handled</option>
        </Select>
        {view !== "handled" && (
          <Select aria-label="Sort by" className="w-40" value={sort} onChange={(e) => setSort(e.target.value as InboxSort)}>
            {Object.entries(INBOX_SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        )}
      </div>
      <p className="-mt-2 text-muted">Sort submissions here. Only what you add goes on the Issues List.</p>

      {view === "waiting" && <Receive />}

      {view !== "handled" && shown.length > 0 && (
        <div role="group" aria-label="Selected items" className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card px-4 py-2 shadow-sm">
          <label className="mr-auto flex min-h-9 items-center gap-3">
            <input type="checkbox" className="size-5" checked={chosen.length === shown.length} onChange={() => setPicked(new Set(chosen.length === shown.length ? [] : shown.map((i) => i.id)))} />
            {chosen.length ? `${chosen.length} selected` : "Select all"}
          </label>
          {chosen.length > 0 && (
            <>
              <Button size="sm" variant="primary" onClick={() => void add(chosen)}>Add to list</Button>
              <Button size="sm" onClick={() => setAsk({ kind: "combine", ids: chosen })}>Combine</Button>
              <Button size="sm" onClick={() => void aside(chosen, view === "waiting")}>{view === "waiting" ? "Set aside" : "Bring back"}</Button>
              {inbox.otherTeams.length > 0 && <Button size="sm" onClick={() => setAsk({ kind: "send", ids: chosen })}>Send to team</Button>}
              <Button size="sm" onClick={() => setAsk({ kind: "dismiss", ids: chosen })}>Dismiss</Button>
            </>
          )}
        </div>
      )}

      {shown.length === 0 ? (
        <Empty title={q ? "Nothing matches" : view === "waiting" ? "Nothing waiting" : view === "later" ? "Nothing set aside" : "Nothing handled yet"} />
      ) : (
        <ul aria-label="Inbox items" className="divide-y divide-line rounded-xl border border-line bg-card">
          {shown.map((i, n) => {
            const age = Math.max(0, daysBetween(localDate(i.receivedAt, w.team.settings.timeZone), today));
            const parts = inbox.items.filter((p) => p.intoItemId === i.id).length;
            const meta = (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                <span>{sender(i) || "No name given"}</span>
                {!i.submitterId && i.senderName && <Badge tone="warn">Not on the roster</Badge>}
                <span>{age === 0 ? "Today" : `${age} ${age === 1 ? "day" : "days"}`}</span>
                {i.source && <span>{sourceLabel(i.source, terms)}</span>}
                {i.horizon === "long" && <Badge>Long-term</Badge>}
                {parts > 0 && <Badge tone="brand">Includes {parts} more</Badge>}
              </p>
            );
            if (view === "handled")
              return (
                <li key={i.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="min-w-60 flex-1">
                    <p className="font-medium break-words">{i.title}</p>
                    <p className="text-sm">{outcome(i, inbox, w.issues)}{i.handledAt && <span className="text-muted">, {formatDate(localDate(i.handledAt, w.team.settings.timeZone))}</span>}</p>
                    {meta}
                  </div>
                  {i.status !== "sent" && (
                    <Button size="sm" aria-label={`Return to inbox: ${i.title}`} onClick={() => void act(() => repo.returnToInbox(i.id), "Back in the inbox.")}>
                      <RotateCcw /> Return to inbox
                    </Button>
                  )}
                </li>
              );
            const manual = sort === "manual";
            return (
              <li
                key={i.id}
                draggable={manual}
                onDragStart={(e) => {
                  setDragged(i.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (!dragged) return;
                  e.preventDefault();
                  setOver(i.id);
                }}
                onDrop={() => {
                  if (dragged && dragged !== i.id) move(dragged, n);
                }}
                onDragEnd={() => {
                  setDragged(null);
                  setOver(null);
                }}
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${over === i.id && dragged !== i.id ? "bg-soft" : ""}`}
              >
                <input type="checkbox" className="size-5 shrink-0" aria-label={`Select: ${i.title}`} checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
                {manual && <GripVertical className="hidden size-4 shrink-0 cursor-grab text-field sm:block" aria-hidden />}
                <div className="min-w-48 flex-1">
                  <button type="button" className="text-left font-medium break-words underline-offset-4 hover:underline" onClick={() => setEditing(i.id)}>{i.title}</button>
                  {meta}
                </div>
                <div className="ml-auto flex shrink-0 items-center">
                  {manual && (
                    <>
                      <Button size="icon" variant="ghost" disabled={n === 0} aria-label={`Move up: ${i.title}`} onClick={() => move(i.id, n - 1)}><ArrowUp /></Button>
                      <Button size="icon" variant="ghost" disabled={n === shown.length - 1} aria-label={`Move down: ${i.title}`} onClick={() => move(i.id, n + 1)}><ArrowDown /></Button>
                    </>
                  )}
                  <Button size="icon" variant="ghost" title={view === "waiting" ? "Set aside" : "Bring back"} aria-label={`${view === "waiting" ? "Set aside" : "Bring back"}: ${i.title}`} onClick={() => void aside([i.id], view === "waiting")}>
                    {view === "waiting" ? <Clock /> : <RotateCcw />}
                  </Button>
                  <Button size="icon" variant="ghost" title="Dismiss" aria-label={`Dismiss: ${i.title}`} onClick={() => setAsk({ kind: "dismiss", ids: [i.id] })}><Trash2 /></Button>
                  <Button size="sm" variant="soft" className="ml-2" aria-label={`Add to list: ${i.title}`} onClick={() => void add([i.id])}>Add to list</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {edited && <InboxDialog key={edited.id} item={edited} parts={inbox.items.filter((p) => p.intoItemId === edited.id)} onClose={() => setEditing(null)} />}
      {ask && <AskDialog ask={ask} inbox={inbox} onClose={() => setAsk(null)} act={act} />}
    </>
  );
}

function outcome(i: InboxItem, inbox: Inbox, issues: { id: Id; title: string }[]) {
  const issue = issues.find((x) => x.id === i.issueId)?.title;
  const into = inbox.items.find((x) => x.id === i.intoItemId)?.title;
  if (i.status === "added") return issue === i.title ? "Added to the Issues List" : `Added to the Issues List, now "${issue}"`;
  if (i.status === "combined") return `Combined into "${issue ?? into}"`;
  if (i.status === "sent") return i.handledNote;
  return i.handledNote ? `Dismissed: ${i.handledNote}` : "Dismissed";
}

/** A stand-in for however submissions will arrive later. */
function Receive() {
  const { w, repo } = useWorkspace();
  const id = useId();
  const [lines, setLines] = useState("");
  const [from, setFrom] = useState("");
  const [source, setSource] = useState("");
  return (
    <Card className="p-4">
      <form
        className="grid items-start gap-3 md:grid-cols-[1fr_12rem_12rem_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          const items = lines.split("\n").map((l) => l.trim()).filter(Boolean);
          if (!items.length) return;
          setLines("");
          const ok = await saves.perform(async () => {
            await repo.receiveInbox(items.map((text) => ({ text, senderName: from, source })));
            return true;
          });
          if (!ok) setLines(lines);
          else announce(items.length === 1 ? "Added to the inbox." : `${items.length} added to the inbox.`);
        }}
      >
        <Field id={`${id}-t`} label="Add submissions" hint="One per line. Paste as many as you like.">
          {(a) => <Textarea {...a} rows={1} className="min-h-11" value={lines} onChange={(e) => setLines(e.target.value)} />}
        </Field>
        <Field id={`${id}-f`} label="Sent by (optional)">
          {(a) => (
            <>
              <Input {...a} list={`${id}-people`} autoComplete="off" value={from} onChange={(e) => setFrom(e.target.value)} />
              <datalist id={`${id}-people`}>{w.people.filter((p) => p.active).map((p) => <option key={p.id} value={p.name} />)}</datalist>
            </>
          )}
        </Field>
        <Field id={`${id}-s`} label="Came from (optional)">
          {(a) => (
            <Select {...a} value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Not recorded</option>
              {ISSUE_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s, w.team.settings.content.terms)}</option>)}
            </Select>
          )}
        </Field>
        <Button type="submit" className="md:mt-6">Add to inbox</Button>
      </form>
    </Card>
  );
}

function AskDialog({ ask, inbox, onClose, act }: { ask: Ask; inbox: Inbox; onClose: () => void; act: (run: () => Promise<unknown>, done: string) => Promise<void> }) {
  const { w, repo } = useWorkspace();
  const { kind, ids } = ask;
  const items = ids.length === 1 ? "this item" : `${ids.length} items`;
  const selected = inbox.items.filter((i) => ids.includes(i.id));
  const others = inbox.items.filter((i) => isPending(i) && !ids.includes(i.id)).sort(byInboxOrder);
  const issues = w.issues.filter((i) => i.status === "open").sort(byOrder);
  const title = kind === "combine" ? `Combine ${items}` : kind === "send" ? `Send ${items} to another team` : `Dismiss ${items}?`;
  return (
    <Dialog open onOpenChange={onClose} title={title} description={ids.length === 1 ? selected[0]?.title : undefined}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("value"));
          const [type, id = ""] = [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)];
          if (kind === "combine") void act(() => repo.combineInbox(ids, type === "item" ? { itemId: id } : { issueId: id }), "Combined. Every original is kept.");
          else if (kind === "send") void act(() => repo.sendInbox(ids, value), "Sent to the other team's inbox.");
          else void act(() => repo.dismissInbox(ids, value), "Dismissed. You can find it under Handled.");
        }}
      >
        {kind === "combine" && (
          <Field id="ask-value" label="Combine into" hint="The one you choose keeps its wording. The others stay readable underneath it.">
            {(a) => (
              <Select {...a} name="value" required defaultValue="">
                <option value="" disabled>Choose one</option>
                {ids.length > 1 && <optgroup label="Selected">{selected.map((i) => <option key={i.id} value={`item:${i.id}`}>{i.title}</option>)}</optgroup>}
                {others.length > 0 && <optgroup label="Also in the inbox">{others.map((i) => <option key={i.id} value={`item:${i.id}`}>{i.title}</option>)}</optgroup>}
                {issues.length > 0 && <optgroup label="On the Issues List">{issues.map((i) => <option key={i.id} value={`issue:${i.id}`}>{i.title}</option>)}</optgroup>}
              </Select>
            )}
          </Field>
        )}
        {kind === "send" && (
          <Field id="ask-value" label={`Team at ${w.client.name}`} hint="It lands in their inbox with the original words, name and date.">
            {(a) => (
              <Select {...a} name="value" required defaultValue="">
                <option value="" disabled>Choose a team</option>
                {inbox.otherTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </Field>
        )}
        {kind === "dismiss" && (
          <Field id="ask-value" label="Reason (optional)" hint="You can return it to the inbox later from Handled.">
            {(a) => <Input {...a} name="value" />}
          </Field>
        )}
        <div className="flex justify-end gap-3">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">{kind === "combine" ? "Combine" : kind === "send" ? "Send" : "Dismiss"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
