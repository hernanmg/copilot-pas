"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { DEFAULT_TENANT_ID, readSession } from "@/lib/session";
import { formatDate, formatMoney, statusLabel } from "@/lib/labels";
import { Notice, StatusPill } from "../components/ui";
import { PolicyForm, type PolicyData } from "./policy-form";
import { CancelPolicyForm } from "./cancel-policy-form";

type PolicyRef = { id: string; policyNumber: string };

type Policy = PolicyData & {
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  renewedFrom?: PolicyRef | null;
  renewedBy?: PolicyRef | null;
};

/** The form open above the list, if any. */
type Panel =
  | { kind: "create" }
  | { kind: "edit" | "renew" | "cancel"; policy: Policy };

type PolicySummary = {
  activeTotal: number;
  renewingWithinWindow: number;
  windowDays: number;
  from: string;
  to: string;
};

type CustomerOpt = { id: string; fullName: string };
type InsurerOpt = { id: string; name: string; code?: string | null };

export default function PoliciesPage() {
  const [tenantId, setTenantId] = useState(DEFAULT_TENANT_ID);
  const [rows, setRows] = useState<Policy[]>([]);
  const [summary, setSummary] = useState<PolicySummary | null>(null);
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [insurers, setInsurers] = useState<InsurerOpt[]>([]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pr, sr, cr, ir] = await Promise.all([
        apiFetch("/policies", undefined, tenantId),
        apiFetch("/policies/summary", undefined, tenantId),
        apiFetch("/customers", undefined, tenantId),
        apiFetch("/insurers", undefined, tenantId),
      ]);
      if (!pr.ok) throw new Error(await errorMessage(pr));
      if (!sr.ok) throw new Error(await errorMessage(sr));
      setRows((await pr.json()) as Policy[]);
      setSummary((await sr.json()) as PolicySummary);
      if (cr.ok) setCustomers((await cr.json()) as CustomerOpt[]);
      if (ir.ok) setInsurers((await ir.json()) as InsurerOpt[]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    const s = readSession();
    if (s?.tenantId) setTenantId(s.tenantId);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const customerName = (id: string) => customers.find((c) => c.id === id)?.fullName;
  const insurerName = (id?: string | null) => insurers.find((i) => i.id === id)?.name;

  function open(next: Panel) {
    setNotice(null);
    setError(null);
    setPanel(next);
  }

  function done(message: string) {
    setPanel(null);
    setNotice(message);
    load();
  }

  return (
    <div className="dashboard-main space-y-8">
      <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="section-title text-3xl font-bold text-white md:text-4xl">Pólizas</h1>
          <p className="section-sub mt-3 max-w-2xl text-slate-400">
            Cartera contratada, vigencias y alertas de renovación.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => load()} className="btn-secondary">
            Recargar
          </button>
          {panel?.kind !== "create" && (
            <button type="button" onClick={() => open({ kind: "create" })} className="btn-primary">
              Nueva póliza
            </button>
          )}
        </div>
      </header>

      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="float-card p-5">
            <div className="kpi-label">Pólizas vigentes</div>
            <div className="kpi-value mt-2 text-slate-50">{summary.activeTotal}</div>
          </div>
          <div className="float-card border-amber-500/30 p-5 shadow-[0_0_40px_-12px_rgba(245,158,11,0.25)]">
            <div className="kpi-label">Renovación en {summary.windowDays} días</div>
            <div className="kpi-value mt-2 text-amber-100">{summary.renewingWithinWindow}</div>
            <p className="mt-1 text-xs text-slate-500">
              Del {formatDate(summary.from)} al {formatDate(summary.to)}
            </p>
          </div>
        </div>
      )}

      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      {panel && panel.kind !== "cancel" && (
        <PolicyForm
          // A new key resets the form when switching policy or mode.
          key={panel.kind === "create" ? "create" : `${panel.kind}-${panel.policy.id}`}
          mode={panel.kind}
          policy={panel.kind === "create" ? undefined : panel.policy}
          customerName={panel.kind === "create" ? undefined : customerName(panel.policy.customerId)}
          customers={customers.map((c) => ({ id: c.id, name: c.fullName }))}
          insurers={insurers}
          onCancel={() => setPanel(null)}
          onDone={(policyNumber) =>
            done(
              panel.kind === "create"
                ? `Póliza ${policyNumber} cargada.`
                : panel.kind === "edit"
                  ? `Póliza ${policyNumber} actualizada.`
                  : `Renovación ${policyNumber} creada para la póliza ${panel.policy.policyNumber}.`,
            )
          }
        />
      )}

      {panel?.kind === "cancel" && (
        <CancelPolicyForm
          key={panel.policy.id}
          policy={panel.policy}
          customerName={customerName(panel.policy.customerId)}
          onCancel={() => setPanel(null)}
          onDone={(policyNumber) => done(`Póliza ${policyNumber} anulada.`)}
        />
      )}

      <div className="dashboard-section-panel overflow-hidden !p-0">
        <div className="border-b border-slate-800/80 px-6 py-4">
          <h2 className="text-lg font-bold text-white">Cartera</h2>
          <p className="mt-1 text-sm text-slate-400">{loading ? "Cargando…" : `${rows.length} registros`}</p>
        </div>
        <div className="record-list">
          <table className="record-table">
            <thead>
              <tr>
                <th>Póliza</th>
                <th>Aseguradora</th>
                <th>Estado</th>
                <th>Vigencia</th>
                <th>Premio</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const cancelled = p.status === "CANCELLED";
                return (
                  <tr
                    key={p.id}
                    data-muted={cancelled || p.status === "EXPIRED"}
                    data-active={panel !== null && panel.kind !== "create" && panel.policy.id === p.id}
                  >
                    <td>
                      <div className="font-semibold text-white">{customerName(p.customerId) ?? "Cliente sin datos"}</div>
                      <div className="mt-0.5 font-mono text-xs text-emerald-300">{p.policyNumber}</div>
                      {p.renewedFrom && (
                        <div className="mt-1 text-xs text-slate-400">
                          Renueva la <span className="font-mono">{p.renewedFrom.policyNumber}</span>
                        </div>
                      )}
                      {p.renewedBy && (
                        <div className="mt-1 text-xs text-sky-300">
                          Renovada con la <span className="font-mono">{p.renewedBy.policyNumber}</span>
                        </div>
                      )}
                      {cancelled && (
                        <div className="mt-1 max-w-xs text-xs text-rose-200">
                          Anulada desde el {formatDate(p.cancelledAt ?? p.startDate)}
                          {p.cancellationReason && <span className="text-slate-400"> · {p.cancellationReason}</span>}
                        </div>
                      )}
                    </td>
                    <td data-label="Aseguradora">{insurerName(p.insurerId) ?? "Sin aseguradora"}</td>
                    <td data-label="Estado">
                      <StatusPill code={p.status}>{statusLabel("policy", p.status)}</StatusPill>
                    </td>
                    <td data-label="Vigencia" className="tabular-nums">
                      <div className="whitespace-nowrap">{formatDate(p.startDate)}</div>
                      <div className="whitespace-nowrap">al {formatDate(p.endDate)}</div>
                    </td>
                    <td data-label="Premio" className="whitespace-nowrap tabular-nums">
                      {formatMoney(p.premium, p.currency)}
                    </td>
                    <td>
                      {!cancelled && (
                        <div className="flex flex-wrap justify-end gap-2 lg:ml-auto lg:max-w-[15rem]">
                          <button
                            type="button"
                            className="btn-secondary"
                            aria-label={`Editar la póliza ${p.policyNumber}`}
                            onClick={() => open({ kind: "edit", policy: p })}
                          >
                            Editar
                          </button>
                          {!p.renewedBy && (
                            <button
                              type="button"
                              className="btn-secondary"
                              aria-label={`Renovar la póliza ${p.policyNumber}`}
                              onClick={() => open({ kind: "renew", policy: p })}
                            >
                              Renovar
                            </button>
                          )}
                          <Link
                            href={`/approvals?kind=ENDORSEMENT&policyId=${p.id}`}
                            className="btn-secondary whitespace-nowrap"
                            aria-label={`Pedir endoso de la póliza ${p.policyNumber}`}
                          >
                            Pedir endoso
                          </Link>
                          <button
                            type="button"
                            className="btn-danger"
                            aria-label={`Anular la póliza ${p.policyNumber}`}
                            onClick={() => open({ kind: "cancel", policy: p })}
                          >
                            Anular
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center">
                    Todavía no hay pólizas. Cargá la primera con “Nueva póliza” o importá tu cartera.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p>
        <Link href="/" className="text-sm font-semibold text-emerald-400 hover:text-emerald-300">
          ← Panel principal
        </Link>
      </p>
    </div>
  );
}
