"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { statusLabel } from "@/lib/labels";
import { Field, MoneyField, Notice } from "../components/ui";

type Option = { id: string; name: string };

/** The policy fields the forms need. */
export type PolicyData = {
  id: string;
  policyNumber: string;
  status: string;
  customerId: string;
  insurerId?: string | null;
  startDate: string;
  endDate: string;
  currency?: string;
  premium?: string | null;
};

export type PolicyFormMode = "create" | "edit" | "renew";

const TERMS = [
  { months: 12, label: "Anual" },
  { months: 6, label: "Semestral" },
  { months: 4, label: "Cuatrimestral" },
  { months: 3, label: "Trimestral" },
  { months: 1, label: "Mensual" },
];

const STATUS_CHOICES: Record<PolicyFormMode, string[]> = {
  create: ["ACTIVE", "PENDING", "EXPIRED", "CANCELLED"],
  edit: ["ACTIVE", "PENDING", "EXPIRED"],
  renew: ["ACTIVE", "PENDING"],
};

export function toDateInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Same day N months later, or the last day of that month when it is shorter. */
function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const lastDay = new Date(y, m - 1 + months + 1, 0).getDate();
  return toDateInput(new Date(y, m - 1 + months, Math.min(d, lastDay)));
}

function nextDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return toDateInput(new Date(y, m - 1, d + 1));
}

/** The listed term that turns start into end, or 0 ("Otra"). */
function termOf(start: string, end: string): number {
  return TERMS.find((t) => addMonths(start, t.months) === end)?.months ?? 0;
}

/** "ABC-1" → "ABC-1-R1", "ABC-1-R1" → "ABC-1-R2". */
function nextRenewalNumber(number: string): string {
  const m = /^(.*-R)(\d+)$/.exec(number);
  return m ? `${m[1]}${Number(m[2]) + 1}` : `${number}-R1`;
}

function initialValues(mode: PolicyFormMode, policy?: PolicyData) {
  const today = toDateInput(new Date());
  if (!policy) {
    return {
      insurerId: "",
      policyNumber: "",
      status: "ACTIVE",
      term: 12,
      startDate: today,
      endDate: addMonths(today, 12),
      currency: "ARS",
      premium: "",
    };
  }
  const start = policy.startDate.slice(0, 10);
  const end = policy.endDate.slice(0, 10);
  const premium = policy.premium == null ? "" : String(Number(policy.premium));
  if (mode === "renew") {
    // The new term starts when the current one ends and keeps its length.
    const term = termOf(start, end) || 12;
    return {
      insurerId: policy.insurerId ?? "",
      policyNumber: nextRenewalNumber(policy.policyNumber),
      status: "ACTIVE",
      term,
      startDate: end,
      endDate: addMonths(end, term),
      currency: policy.currency ?? "ARS",
      premium,
    };
  }
  return {
    insurerId: policy.insurerId ?? "",
    policyNumber: policy.policyNumber,
    status: policy.status,
    term: termOf(start, end),
    startDate: start,
    endDate: end,
    currency: policy.currency ?? "ARS",
    premium,
  };
}

const TITLES: Record<PolicyFormMode, string> = {
  create: "Nueva póliza",
  edit: "Editar póliza",
  renew: "Renovar póliza",
};

const SUBMIT: Record<PolicyFormMode, [string, string]> = {
  create: ["Guardar póliza", "Guardando…"],
  edit: ["Guardar cambios", "Guardando…"],
  renew: ["Crear renovación", "Creando…"],
};

/**
 * Create a policy, edit one, or create the next term of one (renew).
 * The customer can only be chosen when creating.
 */
export function PolicyForm({
  mode,
  policy,
  customerName,
  customers,
  insurers,
  onDone,
  onCancel,
}: {
  mode: PolicyFormMode;
  policy?: PolicyData;
  /** Shown instead of the customer picker when editing or renewing. */
  customerName?: string;
  customers: Option[];
  insurers: Option[];
  onDone: (policyNumber: string) => void;
  onCancel: () => void;
}) {
  const [initial] = useState(() => initialValues(mode, policy));
  const [customerId, setCustomerId] = useState("");
  const [insurerId, setInsurerId] = useState(initial.insurerId);
  const [policyNumber, setPolicyNumber] = useState(initial.policyNumber);
  const [status, setStatus] = useState(initial.status);
  const [term, setTerm] = useState(initial.term);
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate);
  const [currency, setCurrency] = useState(initial.currency);
  const [premium, setPremium] = useState(initial.premium);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeStart(value: string) {
    setStartDate(value);
    if (value && term) setEndDate(addMonths(value, term));
  }

  function changeTerm(months: number) {
    setTerm(months);
    if (startDate && months) setEndDate(addMonths(startDate, months));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const terms = {
      insurerId,
      policyNumber: policyNumber.trim(),
      status,
      startDate,
      endDate,
      currency,
    };
    const amount = premium === "" ? null : Number(premium);
    let path = "/policies";
    let method = "POST";
    let body: Record<string, unknown>;
    if (mode === "create") {
      body = { ...terms, customerId, premium: amount ?? undefined };
    } else if (mode === "edit") {
      path = `/policies/${policy!.id}`;
      method = "PATCH";
      body = { ...terms, premium: amount };
    } else {
      path = `/policies/${policy!.id}/renew`;
      body = { ...terms, premium: amount ?? undefined };
    }
    try {
      const res = await apiFetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      onDone(policyNumber.trim());
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSaving(false);
    }
  }

  const [submitLabel, savingLabel] = SUBMIT[mode];

  return (
    <form onSubmit={submit} className="dashboard-section-panel space-y-5">
      <div>
        <h2 className="text-lg font-bold text-white">
          {TITLES[mode]}
          {policy && <span className="ml-2 font-mono text-base text-emerald-300">{policy.policyNumber}</span>}
        </h2>
        {mode === "renew" && (
          <p className="mt-1 text-sm text-slate-400">
            Se crea una póliza nueva para el período siguiente, vinculada a la actual. La póliza actual no cambia.
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {mode === "create" ? (
          <Field
            label="Cliente"
            hint={
              <Link href="/customers" className="text-emerald-400 hover:text-emerald-300">
                ¿No está en la lista? Cargalo en Clientes
              </Link>
            }
          >
            <select
              className="input-producer w-full"
              required
              autoFocus
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Seleccionar…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div>
            <div className="text-xs font-medium text-slate-300">Cliente</div>
            <div className="mt-1.5 flex min-h-[42px] items-center font-semibold text-white">
              {customerName ?? "Cliente sin datos"}
            </div>
          </div>
        )}
        <Field
          label="Aseguradora"
          hint={
            mode === "create" ? (
              <Link href="/insurers" className="text-emerald-400 hover:text-emerald-300">
                Agregar una aseguradora
              </Link>
            ) : undefined
          }
        >
          <select
            className="input-producer w-full"
            required
            value={insurerId}
            onChange={(e) => setInsurerId(e.target.value)}
          >
            <option value="">Seleccionar…</option>
            {insurers.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={mode === "renew" ? "Número de la renovación" : "Número de póliza"}
          hint={mode === "renew" ? "Sugerido a partir del número actual; cambialo si la aseguradora asignó otro." : undefined}
        >
          <input
            className="input-producer w-full"
            required
            autoFocus={mode !== "create"}
            pattern=".*\S.*"
            title="Escribí el número de póliza"
            maxLength={60}
            autoComplete="off"
            value={policyNumber}
            onChange={(e) => setPolicyNumber(e.target.value)}
          />
        </Field>
        <Field label="Inicio de vigencia">
          <input
            type="date"
            className="input-producer w-full"
            required
            value={startDate}
            onChange={(e) => changeStart(e.target.value)}
          />
        </Field>
        <Field label="Duración">
          <select
            className="input-producer w-full"
            value={term}
            onChange={(e) => changeTerm(Number(e.target.value))}
          >
            {TERMS.map((t) => (
              <option key={t.months} value={t.months}>
                {t.label}
              </option>
            ))}
            <option value={0}>Otra</option>
          </select>
        </Field>
        <Field label="Fin de vigencia">
          <input
            type="date"
            className="input-producer w-full"
            required
            min={startDate ? nextDay(startDate) : undefined}
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setTerm(0);
            }}
          />
        </Field>
        <MoneyField
          label="Premio"
          amount={premium}
          currency={currency}
          onAmount={setPremium}
          onCurrency={setCurrency}
        />
        <Field label="Estado">
          <select
            className="input-producer w-full"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {STATUS_CHOICES[mode].map((s) => (
              <option key={s} value={s}>
                {statusLabel("policy", s)}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {mode === "edit" && (
        <p className="text-xs text-slate-400">Para anular la póliza usá “Anular” en la cartera.</p>
      )}

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? savingLabel : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
}
