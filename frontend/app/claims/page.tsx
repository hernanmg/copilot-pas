"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { DEFAULT_TENANT_ID, readSession } from "@/lib/session";
import { claimTypeLabel, formatDateTime, statusLabel } from "@/lib/labels";
import { Pill, StatusPill } from "../components/ui";

type Claim = {
  id: string;
  type: string;
  status: string;
  customerId: string;
  policyId: string;
  eventDatetime?: string;
  eventLocation?: string;
  requiresHumanReview?: boolean;
  createdAt: string;
};

function ClaimsFallback() {
  return (
    <div className="space-y-4">
      <div className="h-10 w-56 animate-pulse rounded-lg bg-slate-800" />
      <div className="card-surface h-64 animate-pulse bg-slate-900/50" />
    </div>
  );
}

export default function ClaimsPage() {
  return (
    <Suspense fallback={<ClaimsFallback />}>
      <ClaimsInner />
    </Suspense>
  );
}

function ClaimsInner() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("claimId");
  const needsReviewOnly = searchParams.get("needsReview") === "1";
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const [tenantId, setTenantId] = useState(DEFAULT_TENANT_ID);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [customerNames, setCustomerNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [res, customersRes] = await Promise.all([
        apiFetch("/claims", undefined, tenantId),
        apiFetch("/customers", undefined, tenantId),
      ]);
      if (!res.ok) throw new Error(await res.text());
      setClaims((await res.json()) as Claim[]);
      if (customersRes.ok) {
        const customers = (await customersRes.json()) as { id: string; fullName: string }[];
        setCustomerNames(Object.fromEntries(customers.map((c) => [c.id, c.fullName])));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error cargando siniestros");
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
    if (!needsReviewOnly) return claims;
    return claims.filter((c) => c.requiresHumanReview === true);
  }, [claims, needsReviewOnly]);

  useEffect(() => {
    if (!highlightId) return;
    const t = window.setTimeout(() => {
      const el = rowRefs.current[highlightId];
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
    return () => window.clearTimeout(t);
  }, [highlightId, filtered]);

  const reviewCount = useMemo(
    () => claims.filter((c) => c.requiresHumanReview === true).length,
    [claims],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-400/90">Operación</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white md:text-3xl">
            Siniestros
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Seguimiento de los siniestros de tu cartera, con marca de revisión humana.
          </p>
          {needsReviewOnly && (
            <p className="mt-2 text-xs text-amber-200/90">
              Filtro activo: solo casos marcados para revisión ({filtered.length}).
              <Link href="/claims" className="ml-2 text-emerald-400 hover:text-emerald-300">
                Ver todos
              </Link>
            </p>
          )}
        </div>
        <div className="card-surface w-full max-w-sm shrink-0 p-4">
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" onClick={load} className="text-sm text-emerald-400 hover:text-emerald-300">
              Recargar
            </button>
            <Link href="/claims/intake" className="text-sm text-sky-400 hover:text-sky-300">
              Nuevo siniestro
            </Link>
            <Link href="/claims/drafts" className="text-sm text-slate-300 hover:text-white">
              Borradores
            </Link>
            <Link href="/claims/intake/config" className="text-sm text-violet-300 hover:text-violet-200">
              Configurar datos
            </Link>
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Con revisión pendiente:{" "}
            <span className="tabular-nums text-slate-300">{reviewCount}</span>
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="card-surface overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-800/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold text-slate-200">
            {needsReviewOnly ? "Siniestros — revisión humana" : "Últimos siniestros"}
          </span>
          {loading && <span className="text-xs text-slate-500">Cargando…</span>}
        </div>
        <div className="record-list">
          <table className="record-table">
            <thead>
              <tr>
                <th>Siniestro</th>
                <th>Estado</th>
                <th>Revisión</th>
                <th>Fecha del hecho</th>
                <th>Lugar</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const isHi = highlightId === c.id;
                return (
                  <tr
                    key={c.id}
                    id={`claim-row-${c.id}`}
                    ref={(el) => {
                      rowRefs.current[c.id] = el;
                    }}
                    data-active={isHi}
                  >
                    <td>
                      <div className="font-semibold text-white">
                        {customerNames[c.customerId] ?? "Cliente sin datos"}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">{claimTypeLabel(c.type)}</div>
                    </td>
                    <td data-label="Estado">
                      <StatusPill code={c.status}>{statusLabel("claim", c.status)}</StatusPill>
                    </td>
                    <td data-label="Revisión">
                      {c.requiresHumanReview ? <Pill tone="warning">Pendiente</Pill> : "—"}
                    </td>
                    <td data-label="Fecha del hecho" className="tabular-nums">
                      {formatDateTime(c.eventDatetime)}
                    </td>
                    <td data-label="Lugar">{c.eventLocation ?? "—"}</td>
                    <td className="text-right">
                      <Link href={`/claims/${c.id}`} className="btn-secondary">
                        Ver detalle
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && !loading && (
                <tr>
                  <td colSpan={6} className="text-center">
                    {needsReviewOnly
                      ? "No hay siniestros pendientes de revisión."
                      : "No hay siniestros todavía. Probá cargar uno nuevo."}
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
