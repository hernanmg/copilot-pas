"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { approvalKindLabel, formatDateTime, formatMoney, statusLabel } from "@/lib/labels";
import { Notice, StatusPill } from "../components/ui";
import { APPROVAL_KINDS, NewApprovalForm } from "./new-approval-form";

type Row = {
  id: string;
  kind: string;
  status: string;
  title: string;
  reference: string | null;
  notes: string | null;
  amount: number | null;
  currency: string | null;
  customerName: string | null;
  policyNumber: string | null;
  claimId: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  createdAt: string;
};

export default function ApprovalsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-400">Cargando…</p>}>
      <ApprovalsInner />
    </Suspense>
  );
}

function ApprovalsInner() {
  const router = useRouter();
  const params = useSearchParams();
  // Policies and claims link here with the request already started.
  const requestedKind = APPROVAL_KINDS.find((k) => k === params.get("kind"));
  const subjectId = params.get("policyId") ?? params.get("claimId") ?? params.get("customerId") ?? "";

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(!!requestedKind);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/producer/approvals");
      if (!res.ok) throw new Error(await errorMessage(res));
      setRows((await res.json()) as Row[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar las solicitudes.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function closeForm() {
    setCreating(false);
    if (requestedKind) router.replace("/approvals");
  }

  async function decide(id: string, status: "APPROVED" | "REJECTED") {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/producer/approvals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(await errorMessage(res));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la decisión.");
    } finally {
      setBusyId(null);
    }
  }

  const pending = rows.filter((r) => r.status === "PENDING").length;

  return (
    <div className="dashboard-main space-y-8">
      <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="section-title text-3xl font-bold text-white md:text-4xl">Aprobaciones</h1>
          <p className="section-sub mt-3 max-w-2xl">
            Cotizaciones, endosos y siniestros que necesitan un visto bueno.
          </p>
        </div>
        {!creating && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setNotice(null);
              setCreating(true);
            }}
          >
            Nueva solicitud
          </button>
        )}
      </header>

      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      {creating && (
        <NewApprovalForm
          initialKind={requestedKind ?? "QUOTE"}
          initialSubjectId={requestedKind ? subjectId : ""}
          onCancel={closeForm}
          onCreated={(title) => {
            closeForm();
            setNotice(`Solicitud “${title}” enviada a aprobación.`);
            load();
          }}
        />
      )}

      <div className="dashboard-section-panel overflow-hidden !p-0">
        <div className="border-b border-slate-700/60 px-6 py-4">
          <h2 className="text-lg font-bold text-white">Solicitudes</h2>
          <p className="mt-1 text-sm text-slate-400">
            {loading ? "Cargando…" : `${pending} pendientes de ${rows.length}`}
          </p>
        </div>
        <div className="record-list">
          <table className="record-table">
            <thead>
              <tr>
                <th>Solicitud</th>
                <th>Tipo</th>
                <th>Importe</th>
                <th>Pedida</th>
                <th>Estado</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-muted={r.status !== "PENDING"}>
                  <td>
                    <div className="font-semibold text-white">{r.title}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {[r.customerName, r.policyNumber && `Póliza ${r.policyNumber}`, r.reference]
                        .filter(Boolean)
                        .join(" · ")}
                      {r.claimId && (
                        <>
                          {" · "}
                          <Link
                            href={`/claims/${r.claimId}`}
                            className="font-semibold text-emerald-400 hover:text-emerald-300"
                          >
                            Ver siniestro
                          </Link>
                        </>
                      )}
                    </div>
                    {r.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{r.notes}</p>}
                  </td>
                  <td data-label="Tipo">{approvalKindLabel(r.kind)}</td>
                  <td data-label="Importe" className="whitespace-nowrap tabular-nums">
                    {formatMoney(r.amount, r.currency)}
                  </td>
                  <td data-label="Pedida">
                    <div className="whitespace-nowrap tabular-nums">{formatDateTime(r.createdAt)}</div>
                    {r.requestedByName && <div className="text-xs text-slate-400">por {r.requestedByName}</div>}
                  </td>
                  <td data-label="Estado">
                    <StatusPill code={r.status}>{statusLabel("approval", r.status)}</StatusPill>
                    {r.decidedByName && (
                      <div className="mt-1 text-xs text-slate-400">por {r.decidedByName}</div>
                    )}
                  </td>
                  <td>
                    {r.status === "PENDING" && (
                      <div className="flex gap-2 sm:justify-end">
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => decide(r.id, "APPROVED")}
                          className="btn-primary"
                        >
                          Aprobar
                        </button>
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => decide(r.id, "REJECTED")}
                          className="btn-secondary"
                        >
                          Rechazar
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center">
                    No hay solicitudes. Creá la primera con “Nueva solicitud”.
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
