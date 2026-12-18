"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { knowledgeScopeLabel } from "@/lib/labels";
import { Field, Notice } from "../components/ui";

type RetrievedChunk = {
  chunkId: string;
  scope: string;
  content: string;
  score: number;
  documentTitle?: string;
};

/** Lets the broker check which fragments the assistant would find for a question. */
export function SearchTest() {
  const [query, setQuery] = useState("¿La póliza cubre granizo y qué documentación piden?");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chunks, setChunks] = useState<RetrievedChunk[] | null>(null);

  async function search(e: FormEvent) {
    e.preventDefault();
    setSearching(true);
    setError(null);
    setChunks(null);
    try {
      const res = await apiFetch("/rag/retrieve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query.trim(),
          filters: {},
          topK: 5,
          audit: { actorType: "USER", skipPersistence: true },
        }),
      });
      if (!res.ok) throw new Error(await errorMessage(res));
      setChunks(((await res.json()) as { chunks?: RetrievedChunk[] }).chunks ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No se pudo hacer la búsqueda.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <section className="dashboard-section-panel space-y-4">
      <h2 className="text-lg font-bold text-white">Probar la búsqueda</h2>
      <form onSubmit={search} className="space-y-3">
        <Field label="Consulta" hint="Muestra en qué partes de tus documentos se apoyaría el asistente.">
          <textarea
            className="input-producer min-h-[72px] w-full resize-y"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <button type="submit" disabled={searching || !query.trim()} className="btn-secondary">
          {searching ? "Buscando…" : "Buscar"}
        </button>
      </form>

      {error && <Notice tone="error">{error}</Notice>}

      {chunks && (
        <p role="status" className="text-sm text-slate-400">
          {chunks.length === 0 ? "No se encontraron fragmentos relacionados." : `${chunks.length} fragmentos encontrados`}
        </p>
      )}

      {chunks && chunks.length > 0 && (
        <div className="space-y-3">
          {chunks.map((c) => (
            <article key={c.chunkId} className="record-item p-4 text-sm">
              <h3 className="font-semibold text-white">{c.documentTitle ?? "Sin título"}</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {knowledgeScopeLabel(c.scope)} · relevancia {Math.round(c.score * 100)}%
              </p>
              <p className="mt-3 whitespace-pre-wrap text-slate-200">{c.content}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
