"use client";

import { Copy, Pencil } from "lucide-react";
import { useState } from "react";
import { GoLink } from "@/components/app-gate";
import { PlaybookEditor } from "@/components/playbook-editor";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Card, Field, Input, Select } from "@/components/ui/field";
import type { Playbook } from "@/domain/types";
import { repository, useLive } from "@/lib/data";
import { announce, saves } from "@/lib/saves";

const load = () => repository.home();

export default function PlaybooksPage() {
  const { data } = useLive("home", load);
  const [editing, setEditing] = useState<Playbook | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  if (!data) return <p className="p-10 text-muted">Loading...</p>;
  const edit = (p: Playbook) => {
    setEditing(p);
    setName(p.name);
    setDescription(p.description);
  };

  return (
    <>
      <SiteHeader label={data.firm.productLabel}>
        <GoLink href="/" className="font-medium underline-offset-4 hover:underline">
          Clients
        </GoLink>
      </SiteHeader>
      <main className="mx-auto max-w-4xl space-y-8 px-5 py-8">
        <div>
          <h1 className="text-3xl font-semibold">Playbooks</h1>
          <p className="mt-2 max-w-2xl text-muted">
            A playbook holds structure, wording and defaults. It never holds people, issues or notes. Each team works from
            its own copy, so changes here reach a team only when you apply them in that team&apos;s settings.
          </p>
        </div>
        <ul className="space-y-3">
          {data.playbooks.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line bg-card px-5 py-4">
              <div className="min-w-60 flex-1">
                <h2 className="font-semibold">
                  {p.name} {p.shipped && <Badge>Built in</Badge>} {p.id === data.firm.defaultPlaybookId && <Badge tone="brand">Default</Badge>}
                </h2>
                <p className="text-sm text-muted">
                  {p.description} {p.content.timing.durationMin} minutes. Version {p.version}.
                </p>
              </div>
              {!p.shipped && (
                <Button size="sm" onClick={() => edit(p)} aria-label={`Edit ${p.name}`}>
                  <Pencil /> Edit
                </Button>
              )}
              <Button
                size="sm"
                aria-label={`Duplicate ${p.name}`}
                onClick={async () => {
                  const copy = await saves.perform(() => repository.duplicatePlaybook(p.id));
                  if (copy) edit(copy);
                }}
              >
                <Copy /> Duplicate
              </Button>
            </li>
          ))}
        </ul>

        <Card>
          <h2 className="text-lg font-semibold">Firm defaults</h2>
          <p className="mb-4 text-sm text-muted">Used for new teams and on client recaps. Finished recaps keep the name they had.</p>
          <form
            key={JSON.stringify(data.firm)}
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const get = (k: string) => String(form.get(k) ?? "").trim();
              const ok = await saves.perform(async () => {
                await repository.updateFirm({
                  name: get("name"),
                  productLabel: get("label"),
                  defaultFacilitator: get("facilitator"),
                  defaultPlaybookId: get("playbook"),
                });
                return true;
              });
              if (ok) announce("Firm defaults saved.");
            }}
          >
            <Field id="firm-name" label="Firm name">{(a) => <Input {...a} name="name" required defaultValue={data.firm.name} />}</Field>
            <Field id="firm-label" label="App label">{(a) => <Input {...a} name="label" required defaultValue={data.firm.productLabel} />}</Field>
            <Field id="firm-fac" label="Default facilitator">{(a) => <Input {...a} name="facilitator" defaultValue={data.firm.defaultFacilitator} />}</Field>
            <Field id="firm-pb" label="Default playbook">
              {(a) => (
                <Select {...a} name="playbook" defaultValue={data.firm.defaultPlaybookId}>
                  {data.playbooks.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Button type="submit" className="justify-self-start">Save firm defaults</Button>
          </form>
        </Card>
      </main>

      <Dialog open={!!editing} onOpenChange={() => setEditing(null)} title="Edit playbook" description="Keep wording generic. Do not add client names or details." wide>
        {editing && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="pb-name" label="Playbook name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
              <Field id="pb-desc" label="Description">{(a) => <Input {...a} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
            </div>
            <PlaybookEditor
              key={editing.id}
              content={editing.content}
              saveLabel="Save playbook"
              onSave={async (content) => {
                if (!(await saves.perform(() => repository.updatePlaybook(editing.id, { name, description, content })))) return;
                announce("Playbook saved. Teams keep their own copy until you apply this one.");
                setEditing(null);
              }}
            />
          </div>
        )}
      </Dialog>
    </>
  );
}
