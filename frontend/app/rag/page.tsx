"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { formatDateTime, knowledgeScopeLabel } from "@/lib/labels";
import { Notice } from "../components/ui";
import { NewDocumentForm } from "./new-document-form";
import { SearchTest } from "./search-test";

type DocumentRow = {
  id: string;
  title: string | null;
  scope: string;
  fileName: string | null;
  chunkCount: number;
  createdByName: string | null;
  createdAt: string;
};

export default function KnowledgePage() {
  const [rows, setRows] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/rag/documents");
      if (!res.ok) throw new Error(await errorMessage(res));
      setRows((await res.json()) as DocumentRow[]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar los documentos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(doc: DocumentRow) {
    const name = doc.title ?? "Sin título";
    if (!window.confirm(`¿Quitar “${name}”? El asistente deja de usarlo para responder.`)) return;
    setBusyId(doc.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/rag/documents/${doc.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await errorMessage(res));
      await load();
      setNotice(`Quitamos “${name}”.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No se pudo quitar el documento.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="dashboard-main space-y-8">
      <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="section-title text-3xl font-bold text-white md:text-4xl">Conocimiento</h1>
          <p className="section-sub mt-3 max-w-2xl">
            Los documentos de tu agencia en los que se apoya el asistente para responder.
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
            Nuevo documento
          </button>
        )}
      </header>

      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      {creating && (
        <NewDocumentForm
          onCancel={() => setCreating(false)}
          onCreated={(title) => {
            setCreating(false);
            setNotice(`“${title}” ya está disponible para el asistente.`);
            load();
          }}
        />
      )}

      <div className="dashboard-section-panel overflow-hidden !p-0">
        <div className="border-b border-slate-700/60 px-6 py-4">
          <h2 className="text-lg font-bold text-white">Documentos</h2>
          <p className="mt-1 text-sm text-slate-400">{loading ? "Cargando…" : `${rows.length} cargados`}</p>
        </div>
        <div className="record-list">
          <table className="record-table">
            <thead>
              <tr>
                <th>Documento</th>
                <th>Tipo</th>
                <th>Fragmentos</th>
                <th>Cargado</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <td>
                    <div className="font-semibold text-white">{d.title ?? "Sin título"}</div>
                    {d.fileName && <div className="mt-0.5 break-all text-xs text-slate-400">{d.fileName}</div>}
                  </td>
                  <td data-label="Tipo">{knowledgeScopeLabel(d.scope)}</td>
                  <td data-label="Fragmentos" className="tabular-nums">
                    {d.chunkCount}
                  </td>
                  <td data-label="Cargado">
                    <div className="tabular-nums">{formatDateTime(d.createdAt)}</div>
                    {d.createdByName && <div className="text-xs text-slate-400">por {d.createdByName}</div>}
                  </td>
                  <td>
                    <div className="flex sm:justify-end">
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => remove(d)}
                        className="btn-danger"
                        aria-label={`Quitar ${d.title ?? "documento sin título"}`}
                      >
                        Quitar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center">
                    Todavía no hay documentos. Subí condiciones, guías o preguntas frecuentes para que el asistente las
                    use.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <SearchTest />

      <p className="flex flex-wrap gap-4">
        <Link href="/agents" className="text-sm font-semibold text-emerald-400 hover:text-emerald-300">
          ← Asistente
        </Link>
        <Link href="/" className="text-sm font-semibold text-slate-400 hover:text-slate-200">
          Panel principal
        </Link>
      </p>
    </div>
  );
}
