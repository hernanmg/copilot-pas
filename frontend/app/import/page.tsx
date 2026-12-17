"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { readSession } from "@/lib/session";
import Link from "next/link";

type ImportType = "customers" | "policies";

interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

interface ImportResult {
  total: number;
  succeeded: number;
  updated: number;
  failed: number;
  errors: ImportRowError[];
}

const TEMPLATES: Record<ImportType, { headers: string; demo: string }> = {
  customers: {
    headers: "fullName,documentType,documentNumber,email,phoneWhatsapp",
    demo: "Juan Pérez,DNI,30123456,juan.perez@email.com,+54911234567",
  },
  policies: {
    headers: "policyNumber,documentNumber,startDate,endDate,status,insurerId,currency,premium",
    demo: "POL-2026-001,30123456,2026-01-01,2027-01-01,ACTIVE,,ARS,15000",
  },
};

function downloadBlob(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

export default function ImportPage() {
  const [type, setType] = useState<ImportType>("customers");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Block browser tab close / refresh while importing
  useEffect(() => {
    if (!importing) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [importing]);

  function pickFile(f: File | null) {
    setFile(f);
    setResult(null);
    setError(null);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (importing) return;
    const f = e.dataTransfer.files[0];
    if (f) pickFile(f);
  }

  async function runImport() {
    if (!file) { setError("Seleccioná un archivo CSV."); return; }
    const session = readSession();
    const tenantId = session?.tenantId;
    if (!tenantId) { setError("Sesión inválida. Iniciá sesión nuevamente."); return; }

    setImporting(true);
    setError(null);
    setResult(null);

    try {
      const form = new FormData();
      form.append("file", file);
      const res = await apiFetch(
        `/import/${type}`,
        { method: "POST", body: form },
        tenantId,
      );
      const json = await res.json() as ImportResult | { message: string; statusCode: number };
      if (!res.ok) {
        setError("message" in json ? String((json as { message: string }).message) : "Error al importar");
      } else {
        setResult(json as ImportResult);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de red");
    } finally {
      // Limpiar archivo siempre al terminar; el resultado queda en pantalla
      setImporting(false);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function downloadErrors() {
    if (!result?.errors.length) return;
    const lines = ["fila,campo,mensaje", ...result.errors.map((e) => `${e.row},"${e.field}","${e.message}"`)];
    downloadBlob(lines.join("\n"), `errores_${type}.csv`);
  }

  function downloadTemplate() {
    const t = TEMPLATES[type];
    downloadBlob(`${t.headers}\n${t.demo}\n`, `plantilla_${type}.csv`);
  }

  return (
    <div className="dashboard-main space-y-10">
      <header className="border-b border-slate-800/80 pb-8">
        <p className="section-kicker">Herramientas</p>
        <h1 className="section-title mt-2 text-3xl font-bold text-white md:text-4xl">Importar cartera</h1>
        <p className="section-sub mt-4 max-w-2xl text-slate-400">
          Carga masiva de clientes o pólizas vía CSV. Las filas con error no se importan; el resto sí.
        </p>
        <div className="section-rule mt-6 max-w-xs" />
      </header>

      {/* Tipo */}
      <div className="dashboard-section-panel space-y-4">
        <h2 className="text-lg font-bold text-white">Tipo de importación</h2>
        <div className="flex gap-3">
          {(["customers", "policies"] as ImportType[]).map((t) => (
            <button
              key={t}
              type="button"
              disabled={importing}
              onClick={() => { setType(t); setFile(null); setResult(null); setError(null); }}
              className={[
                "rounded-xl border px-5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40",
                type === t
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]"
                  : "border-slate-700/60 text-slate-300 hover:border-slate-600 hover:bg-slate-800/40",
              ].join(" ")}
            >
              {t === "customers" ? "Clientes" : "Pólizas"}
            </button>
          ))}
          <button
            type="button"
            disabled={importing}
            onClick={downloadTemplate}
            className="ml-auto flex items-center gap-1.5 rounded-xl border border-slate-700/60 px-4 py-2 text-sm text-slate-300 hover:border-slate-500 hover:bg-slate-800/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
            </svg>
            Descargar plantilla
          </button>
        </div>

        <div className="mt-1 rounded-xl border border-slate-700/40 bg-slate-900/40 px-4 py-3 text-xs text-slate-400">
          <span className="font-semibold text-slate-300">Columnas {type === "customers" ? "clientes" : "pólizas"}:</span>{" "}
          <code className="text-emerald-300/80">{TEMPLATES[type].headers}</code>
        </div>
      </div>

      {/* Drop zone — con overlay de spinner durante la importación */}
      <div className="dashboard-section-panel relative space-y-4">
        {/* Overlay de bloqueo */}
        {importing && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-slate-900/80 backdrop-blur-sm">
            <Spinner className="h-8 w-8 text-emerald-400" />
            <p className="text-sm font-semibold text-slate-200">Importando, no cierres esta pestaña…</p>
          </div>
        )}

        <h2 className="text-lg font-bold text-white">Archivo CSV</h2>

        <div
          role="button"
          tabIndex={importing ? -1 : 0}
          onClick={() => { if (!importing) inputRef.current?.click(); }}
          onKeyDown={(e) => { if (!importing && e.key === "Enter") inputRef.current?.click(); }}
          onDragOver={(e) => { e.preventDefault(); if (!importing) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={[
            "flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-8 py-12 transition",
            importing
              ? "cursor-not-allowed border-slate-700 opacity-50"
              : dragging
              ? "cursor-pointer border-emerald-400 bg-emerald-500/10"
              : file
              ? "cursor-pointer border-emerald-600/50 bg-emerald-950/20"
              : "cursor-pointer border-slate-700 hover:border-slate-500 hover:bg-slate-800/30",
          ].join(" ")}
        >
          <svg className={`h-10 w-10 ${file ? "text-emerald-400" : "text-slate-500"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
          </svg>
          {file ? (
            <div className="text-center">
              <p className="font-semibold text-emerald-300">{file.name}</p>
              <p className="text-sm text-slate-400">{(file.size / 1024).toFixed(1)} KB · Clic para cambiar</p>
            </div>
          ) : (
            <div className="text-center">
              <p className="font-semibold text-slate-300">Arrastrá el archivo acá o hacé clic para seleccionar</p>
              <p className="mt-1 text-sm text-slate-500">Solo archivos .csv</p>
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            disabled={importing}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={runImport}
            disabled={importing || !file}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {importing && <Spinner className="h-4 w-4" />}
            {importing ? "Importando…" : "Importar"}
          </button>
          {file && !importing && (
            <button
              type="button"
              onClick={() => pickFile(null)}
              className="text-sm text-slate-500 hover:text-slate-300"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Resultado */}
      {result && (
        <div className="dashboard-section-panel space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-lg font-bold text-white">Resultado</h2>
            {result.errors.length > 0 && (
              <button
                type="button"
                onClick={downloadErrors}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700/60 px-4 py-2 text-sm text-slate-300 hover:border-slate-500 hover:bg-slate-800/40"
              >
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
                Descargar errores como CSV
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-4">
            <div className="float-card min-w-[110px] flex-1 p-4">
              <div className="kpi-label">Total</div>
              <div className="kpi-value mt-1 text-2xl">{result.total}</div>
            </div>
            <div className="float-card min-w-[110px] flex-1 border-emerald-500/30 p-4 shadow-[0_0_30px_-10px_rgba(16,185,129,0.3)]">
              <div className="kpi-label">Nuevos</div>
              <div className="kpi-value mt-1 text-2xl text-emerald-300">{result.succeeded}</div>
            </div>
            {result.updated > 0 && (
              <div className="float-card min-w-[110px] flex-1 border-sky-500/30 p-4 shadow-[0_0_30px_-10px_rgba(14,165,233,0.3)]">
                <div className="kpi-label">Actualizados</div>
                <div className="kpi-value mt-1 text-2xl text-sky-300">{result.updated}</div>
              </div>
            )}
            <div className={`float-card min-w-[110px] flex-1 p-4 ${result.failed > 0 ? "border-rose-500/30 shadow-[0_0_30px_-10px_rgba(239,68,68,0.3)]" : ""}`}>
              <div className="kpi-label">Con error</div>
              <div className={`kpi-value mt-1 text-2xl ${result.failed > 0 ? "text-rose-300" : ""}`}>{result.failed}</div>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-700/60">
              <table className="w-full text-sm">
                <thead className="bg-slate-950/60 text-left text-xs font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Fila</th>
                    <th className="px-4 py-3">Campo</th>
                    <th className="px-4 py-3">Mensaje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {result.errors.map((e, i) => (
                    <tr key={i} className="hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 font-mono text-slate-400">{e.row}</td>
                      <td className="px-4 py-2.5 font-mono text-amber-300/80">{e.field}</td>
                      <td className="px-4 py-2.5 text-rose-200">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result.failed === 0 && result.succeeded + result.updated > 0 && (
            <p className="text-sm text-emerald-300">
              ✓ Todos los registros procesados sin errores.
            </p>
          )}
        </div>
      )}

      <p className="text-center">
        <Link href="/" className="text-sm font-semibold text-emerald-400 hover:text-emerald-300">
          ← Panel principal
        </Link>
      </p>
    </div>
  );
}
