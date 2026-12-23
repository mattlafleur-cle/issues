"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import type { Person } from "@/domain/types";
import { useWorkspace } from "@/lib/data";
import { saves } from "@/lib/saves";
import { Button } from "./ui/button";
import { Input } from "./ui/field";

/** Adds someone to this team's roster without leaving the screen. Safe inside another form. */
export function AddPerson({ onAdded }: { onAdded?: (person: Person) => void }) {
  const { repo } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const add = async () => {
    if (!name.trim()) return;
    const person = await saves.perform(() => repo.addPerson(name));
    if (!person) return;
    setName("");
    setOpen(false);
    onAdded?.(person);
  };
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <UserPlus /> Add person
      </Button>
    );
  return (
    <span className="flex gap-2">
      <Input
        autoFocus
        aria-label="New person's name"
        placeholder="Name"
        className="w-44"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key !== "Enter") return;
          e.preventDefault();
          void add();
        }}
      />
      <Button onClick={() => void add()}>Add</Button>
    </span>
  );
}
