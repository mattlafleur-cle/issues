"use client";

import { useState, type ComponentProps } from "react";
import { saves } from "@/lib/saves";
import { Input, Textarea } from "./ui/field";

/**
 * A text field that saves itself. saveKey must be unique to the record and field.
 * Changes made in another tab appear unless this field holds newer typing.
 */
export function DraftText({
  saveKey,
  value,
  onSave,
  single,
  ...props
}: Omit<ComponentProps<"textarea">, "value" | "onChange"> & {
  saveKey: string;
  value: string;
  onSave: (value: string) => Promise<unknown>;
  single?: boolean;
}) {
  const [stored, setStored] = useState(value);
  const [local, setLocal] = useState(() => saves.latest(saveKey, value));
  if (value !== stored) {
    setStored(value);
    if (local === stored) setLocal(value);
  }
  const change = (next: string) => {
    setLocal(next);
    saves.schedule(saveKey, next, value, () => onSave(next));
  };
  return single ? (
    <Input data-save-key={saveKey} {...(props as ComponentProps<"input">)} value={local} onChange={(e) => change(e.target.value)} />
  ) : (
    <Textarea data-save-key={saveKey} {...props} value={local} onChange={(e) => change(e.target.value)} />
  );
}
