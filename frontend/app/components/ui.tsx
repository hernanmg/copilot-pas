import type { ReactNode } from "react";

type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const PILL_TONES: Record<Tone, string> = {
  neutral: "bg-slate-700/70 text-slate-200 ring-slate-500/40",
  success: "bg-emerald-500/20 text-emerald-100 ring-emerald-500/40",
  warning: "bg-amber-500/20 text-amber-100 ring-amber-500/45",
  danger: "bg-rose-500/20 text-rose-100 ring-rose-500/40",
  info: "bg-sky-500/20 text-sky-100 ring-sky-500/40",
};

/** Tone of every status code the API returns. Unknown codes stay neutral. */
const STATUS_TONES: Record<string, Tone> = {
  ACTIVE: "success",
  APPROVED: "success",
  CONVERTED: "success",
  DONE: "success",
  PENDING: "warning",
  IN_REVIEW: "warning",
  SUBMITTED: "info",
  IN_PROGRESS: "info",
  REJECTED: "danger",
  EXPIRED: "danger",
};

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${PILL_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatusPill({ code, children }: { code: string; children: ReactNode }) {
  return <Pill tone={STATUS_TONES[code]}>{children}</Pill>;
}

export function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={[
        "rounded-2xl border px-4 py-3 text-sm",
        tone === "error"
          ? "border-rose-500/40 bg-rose-950/35 text-rose-100"
          : "border-emerald-500/40 bg-emerald-950/35 text-emerald-100",
      ].join(" ")}
    >
      {children}
    </div>
  );
}

/** Label + control. The control goes inside the label, so no ids are needed. */
export function Field({
  label,
  hint,
  className = "",
  children,
}: {
  label: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className="block text-xs font-medium text-slate-300">
        {label}
        <span className="mt-1.5 block">{children}</span>
      </label>
      {hint && <p className="mt-1.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

/** Optional amount with its currency. */
export function MoneyField({
  label,
  amount,
  currency,
  onAmount,
  onCurrency,
}: {
  label: string;
  amount: string;
  currency: string;
  onAmount: (value: string) => void;
  onCurrency: (value: string) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs font-medium text-slate-300">{label} (opcional)</legend>
      <div className="mt-1.5 flex gap-2">
        <select
          aria-label="Moneda"
          className="input-producer shrink-0"
          value={currency}
          onChange={(e) => onCurrency(e.target.value)}
        >
          <option value="ARS">$</option>
          <option value="USD">US$</option>
        </select>
        <input
          type="number"
          aria-label={label}
          className="input-producer w-full min-w-0"
          min={0}
          step="0.01"
          inputMode="decimal"
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
        />
      </div>
    </fieldset>
  );
}
