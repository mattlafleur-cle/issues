"use client";

import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Dialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  wide?: boolean;
  /** Where focus goes afterwards. Defaults to the control that had it. */
  returnFocus?: () => HTMLElement | null;
  children: ReactNode;
}) {
  return (
    <D.Root open={props.open} onOpenChange={props.onOpenChange}>
      <D.Portal>
        <D.Overlay className="no-print fixed inset-0 z-40 bg-ink/45" />
        <D.Content
          {...(props.description ? {} : { "aria-describedby": undefined })}
          onCloseAutoFocus={(event) => {
            const target = props.returnFocus?.();
            if (target?.isConnected) {
              event.preventDefault();
              target.focus({ preventScroll: true });
            }
          }}
          className={cn(
            "no-print fixed top-[8vh] left-1/2 z-50 max-h-[84vh] w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-xl bg-card p-6 shadow-xl",
            props.wide ? "max-w-3xl" : "max-w-lg",
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-xl font-semibold">{props.title}</D.Title>
              {props.description && <D.Description className="mt-1 text-muted">{props.description}</D.Description>}
            </div>
            <D.Close className="-mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg hover:bg-paper" aria-label="Close">
              <X className="size-5" />
            </D.Close>
          </div>
          {props.children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
