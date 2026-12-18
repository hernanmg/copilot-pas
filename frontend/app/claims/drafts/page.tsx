"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { DEFAULT_TENANT_ID, readSession } from "@/lib/session";
import { claimFieldLabel, formatDateTime, statusLabel } from "@/lib/labels";
import { StatusPill } from "../../components/ui";

type ClaimDraft = {
  id: string;
  status: "DRAFT" | "CONVERTED" | "CANCELLED";
  customerId?: string | null;
  policyId?: string | null;
  sourceConversationId?: string | null;
  missingFields?: string[] | null;
  convertedClaimId?: string | null;
  updatedAt: string;
  createdAt: string;
};

function DraftsFallback() {
  return (
    <div className="space-y-4">
      <div className="h-10 w-56 animate-pulse rounded-lg bg-slate-800" />
      <div className="card-surface h-64 animate-pulse bg-slate-900/50" />
    </div>
  );
}

export default function ClaimDraftsPage() {
  return (
    <Suspense fallback={<DraftsFallback />}>
      <ClaimDraftsInner />
    </Suspense>
  );
}

function ClaimDraftsInner() {
  const [tenantId, setTenantId] = useState(DEFAULT_TENANT_ID);
  const [rows, setRows] = useState<ClaimDraft[]>([]);
  const [customerNames, setCustomerNames] = useState<Record<string, string>>({});
  const [policyNumbers, setPolicyNumbers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyPending, setOnlyPending] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [res, customersRes, policiesRes] = await Promise.all([
        apiFetch("/claims/drafts", undefined, tenantId),
        apiFetch("/customers", undefined, tenantId),
        apiFetch("/policies", undefined, tenantId),
      ]);
      if (!res.ok) throw new Error(await res.text());
      setRows((await res.json()) as ClaimDraft[]);
      if (customersRes.ok) {
        const customers = (await customersRes.json()) as { id: string; fullName: string }[];
        setCustomerNames(Object.fromEntries(customers.map((c) => [c.id, c.fullName])));
      }
      if (policiesRes.ok) {
        const policies = (await policiesRes.json()) as { id: string; policyNumber: string }[];
        setPolicyNumbers(Object.fromEntries(policies.map((p) => [p.id, p.policyNumber])));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error cargando borradores");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const s = readSession();
    if (s?.tenantId) setTenantId(s.tenantId);
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (!onlyPending) return rows;
    return rows.filter((d) => d.status === "DRAFT" && (d.missingFields ?? []).length > 0);
  }, [rows, onlyPending]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-400/90">Operación</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white md:text-3xl">Borradores</h1>
          <p className="mt-1 text-sm text-slate-400">
            Borradores de siniestro pendientes de completar o ya convertidos.
          </p>
        </div>

        <div className="card-surface w-full max-w-sm shrink-0 p-4">
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={load} className="text-sm text-emerald-400 hover:text-emerald-300">
              Recargar
            </button>
            <Link href="/claims" className="text-sm text-slate-400 hover:text-slate-200">
              ← Siniestros
            </Link>
            <Link href="/claims/intake/config" className="text-sm text-violet-300 hover:text-violet-200">
              Configurar datos
            </Link>
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
            Solo los que tienen datos pendientes
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="card-surface overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
          <span className="text-sm font-semibold text-slate-200">
            {onlyPending ? "Pendientes" : "Todos"} · {filtered.length}
          </span>
          {loading && <span className="text-xs text-slate-500">Cargando…</span>}
        </div>
        <div className="record-list">
          <table className="record-table">
            <thead>
              <tr>
                <th>Borrador</th>
                <th>Estado</th>
                <th>Datos que faltan</th>
                <th>Actualizado</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.id} data-muted={d.status !== "DRAFT"}>
                  <td>
                    <div className="font-semibold text-white">
                      {d.customerId ? customerNames[d.customerId] ?? "Cliente sin datos" : "Sin cliente asignado"}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {d.policyId ? `Póliza ${policyNumbers[d.policyId] ?? "sin datos"}` : "Sin póliza"}
                      {d.sourceConversationId && (
                        <>
                          {" · "}
                          <Link
                            href={`/inbox?conversationId=${d.sourceConversationId}`}
                            className="font-semibold text-emerald-400 hover:text-emerald-300"
                          >
                            Ver conversación
                          </Link>
                        </>
                      )}
                    </div>
                  </td>
                  <td data-label="Estado">
                    <StatusPill code={d.status}>{statusLabel("draft", d.status)}</StatusPill>
                  </td>
                  <td data-label="Datos que faltan">
                    {(d.missingFields ?? []).length > 0 ? (
                      <span className="text-amber-200">{(d.missingFields ?? []).map(claimFieldLabel).join(", ")}</span>
                    ) : (
                      "Ninguno"
                    )}
                  </td>
                  <td data-label="Actualizado" className="tabular-nums">
                    {formatDateTime(d.updatedAt)}
                  </td>
                  <td className="text-right">
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <Link href={`/claims/drafts/${d.id}`} className="btn-secondary">
                        Abrir
                      </Link>
                      {d.convertedClaimId && (
                        <Link href={`/claims/${d.convertedClaimId}`} className="btn-secondary">
                          Ver siniestro
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="text-center">
                    No hay borradores para mostrar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

