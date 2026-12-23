import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export const control =
  "w-full rounded-lg border border-field bg-card px-3 py-2 text-[15px] text-ink placeholder:text-muted aria-invalid:border-alert aria-invalid:border-2";

export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(control, "min-h-11", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => (
  <textarea rows={2} className={cn(control, "min-h-20 resize-y", className)} {...p} />
);
export const Select = ({ className, ...p }: ComponentProps<"select">) => (
  <select className={cn(control, "min-h-11 pr-8", className)} {...p} />
);

/** Label, control, hint and error, joined for assistive technology. */
export function Field(props: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (aria: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const { id, label, hint, error } = props;
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={cn("space-y-1", props.className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {props.children({ id, ...(error && { "aria-invalid": true as const }), ...(described && { "aria-describedby": described }) })}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Badge({ tone = "plain", className, ...p }: ComponentProps<"span"> & { tone?: "plain" | "brand" | "warn" | "alert" }) {
  const tones = {
    plain: "bg-ink/6 text-ink",
    brand: "bg-soft text-brand-dark",
    warn: "bg-warn-soft text-warn",
    alert: "bg-alert-soft text-alert",
  };
  return <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)} {...p} />;
}

export const Card = ({ className, ...p }: ComponentProps<"section">) => (
  <section className={cn("rounded-xl border border-line bg-card p-5", className)} {...p} />
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-xl border border-dashed border-field px-6 py-10 text-center">
    <p className="font-medium">{title}</p>
    {children && <div className="mt-2 text-muted">{children}</div>}
  </div>
);
