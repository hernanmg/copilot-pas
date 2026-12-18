"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/labels";
import { Field, Notice } from "../components/ui";
import { toDateInput, type PolicyData } from "./policy-form";

const REASONS = [
  "Falta de pago",
  "Pedido del asegurado",
  "Venta o baja del bien asegurado",
  "Cambio de aseguradora",
  "Decisión de la aseguradora",
  "Otro",
];

/** Today, kept inside the policy term. */
function defaultDate(start: string, end: string): string {
  const today = toDateInput(new Date());
  if (today < start) return start;
  if (today > end) return end;
  return today;
}

export function CancelPolicyForm({
  policy,
  customerName,
  onDone,
  onCancel,
}: {
  policy: PolicyData;
  customerName?: string;
  onDone: (policyNumber: string) => void;
  onCancel: () => void;
}) {
  const start = policy.startDate.slice(0, 10);
  const end = policy.endDate.slice(0, 10);
  const [cancelledAt, setCancelledAt] = useState(() => defaultDate(start, end));
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const text = detail.trim();
    try {
      const res = await apiFetch(`/policies/${policy.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancelledAt,
          reason: reason === "Otro" ? text : text ? `${reason}: ${text}` : reason,
        }),
      });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      onDone(policy.policyNumber);
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="dashboard-section-panel space-y-5 border-rose-500/40">
      <div>
        <h2 className="text-lg font-bold text-white">
          Anular póliza <span className="font-mono text-base text-rose-200">{policy.policyNumber}</span>
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          {customerName ?? "Cliente sin datos"} · vigencia del {formatDate(start)} al {formatDate(end)}. Una vez
          anulada, la póliza ya no se puede editar ni renovar.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Anulada desde" hint="Tiene que estar dentro de la vigencia.">
          <input
            type="date"
            className="input-producer w-full"
            required
            autoFocus
            min={start}
            max={end}
            value={cancelledAt}
            onChange={(e) => setCancelledAt(e.target.value)}
          />
        </Field>
        <Field label="Motivo">
          <select
            className="input-producer w-full"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            <option value="">Seleccionar…</option>
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={reason === "Otro" ? "Detalle" : "Detalle (opcional)"}
          className="sm:col-span-2 lg:col-span-1"
        >
          <textarea
            className="input-producer w-full"
            rows={2}
            maxLength={400}
            required={reason === "Otro"}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
          />
        </Field>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className="btn-danger">
          {saving ? "Anulando…" : "Anular póliza"}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Volver
        </button>
      </div>
    </form>
  );
}
