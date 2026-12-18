"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { approvalKindLabel, claimTypeLabel, formatDateTime } from "@/lib/labels";
import { Field, MoneyField, Notice } from "../components/ui";

export const APPROVAL_KINDS = ["QUOTE", "ENDORSEMENT", "CLAIM_APPROVAL"] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

/** What each kind of request is about, and the field the API expects for it. */
const SUBJECT = {
  QUOTE: { field: "customerId", label: "Cliente", placeholder: "Ej.: Cotización todo riesgo, Corolla 2024" },
  ENDORSEMENT: { field: "policyId", label: "Póliza", placeholder: "Ej.: Cambio de suma asegurada" },
  CLAIM_APPROVAL: { field: "claimId", label: "Siniestro", placeholder: "Ej.: Aprobar indemnización por granizo" },
} as const;

type Customer = { id: string; fullName: string };
type Policy = { id: string; policyNumber: string; customerId: string };
type Claim = { id: string; type: string; customerId: string; eventDatetime?: string };
type Option = { id: string; label: string };

export function NewApprovalForm({
  initialKind,
  initialSubjectId,
  onCreated,
  onCancel,
}: {
  initialKind: ApprovalKind;
  initialSubjectId: string;
  onCreated: (title: string) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<ApprovalKind>(initialKind);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [options, setOptions] = useState<Record<ApprovalKind, Option[]> | null>(null);
  const [title, setTitle] = useState("");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("ARS");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadOptions() {
      try {
        const responses = await Promise.all([
          apiFetch("/customers"),
          apiFetch("/policies"),
          apiFetch("/claims"),
        ]);
        const failed = responses.find((r) => !r.ok);
        if (failed) throw new Error(await errorMessage(failed));
        const [customers, policies, claims] = (await Promise.all(
          responses.map((r) => r.json()),
        )) as [Customer[], Policy[], Claim[]];
        if (cancelled) return;
        const names = new Map(customers.map((c) => [c.id, c.fullName]));
        const nameOf = (id: string) => names.get(id) ?? "Cliente sin datos";
        setOptions({
          QUOTE: customers.map((c) => ({ id: c.id, label: c.fullName })),
          ENDORSEMENT: policies.map((p) => ({
            id: p.id,
            label: `${p.policyNumber} · ${nameOf(p.customerId)}`,
          })),
          CLAIM_APPROVAL: claims.map((c) => ({
            id: c.id,
            label: [claimTypeLabel(c.type), nameOf(c.customerId), c.eventDatetime && formatDateTime(c.eventDatetime)]
              .filter(Boolean)
              .join(" · "),
          })),
        });
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "No se pudieron cargar los datos.");
      }
    }
    loadOptions();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch("/producer/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title: title.trim(),
          [SUBJECT[kind].field]: subjectId,
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
          ...(amount !== "" ? { amount: Number(amount), currency } : {}),
        }),
      });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      onCreated(title.trim());
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSaving(false);
    }
  }

  const subject = SUBJECT[kind];

  return (
    <form onSubmit={submit} className="dashboard-section-panel space-y-5">
      <h2 className="text-lg font-bold text-white">Nueva solicitud</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo">
          <select
            className="input-producer w-full"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as ApprovalKind);
              setSubjectId("");
            }}
          >
            {APPROVAL_KINDS.map((k) => (
              <option key={k} value={k}>
                {approvalKindLabel(k)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={subject.label}>
          <select
            className="input-producer w-full"
            required
            disabled={!options}
            value={options ? subjectId : ""}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            <option value="">{options ? "Seleccionar…" : "Cargando…"}</option>
            {options?.[kind].map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Qué hay que aprobar" className="sm:col-span-2">
          <input
            className="input-producer w-full"
            required
            pattern=".*\S.*"
            title="Contá qué hay que aprobar"
            maxLength={200}
            placeholder={subject.placeholder}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Referencia (opcional)">
          <input
            className="input-producer w-full"
            maxLength={60}
            placeholder="Ej.: COT-2026-015"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </Field>
        <MoneyField
          label="Importe"
          amount={amount}
          currency={currency}
          onAmount={setAmount}
          onCurrency={setCurrency}
        />
        <Field label="Detalle (opcional)" className="sm:col-span-2">
          <textarea
            className="input-producer min-h-[88px] w-full resize-y"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving || !options} className="btn-primary">
          {saving ? "Enviando…" : "Enviar a aprobación"}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
}
