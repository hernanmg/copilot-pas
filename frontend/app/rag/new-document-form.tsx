"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { knowledgeScopeLabel } from "@/lib/labels";
import { Field, Notice } from "../components/ui";

const SCOPES = ["INSURER_CONDITIONS", "POLICY_DOCUMENT", "FAQ", "PLAYBOOK", "GENERIC_KB"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const EXAMPLE = {
  title: "Preguntas frecuentes: cobertura de granizo",
  scope: "FAQ",
  text: `Pregunta: ¿La póliza cubre daños por granizo en el vehículo?
Respuesta: Sí, la cobertura todo riesgo con cláusula de fenómenos naturales incluye granizo, siempre que el siniestro se denuncie dentro de las 72 horas y se aporten fotos del vehículo y del entorno.

Pregunta: ¿Qué documentación pide la aseguradora?
Respuesta: Fotos del daño, denuncia policial si hubo terceros, y el formulario de siniestro firmado por el titular.

Pregunta: ¿Hay franquicia?
Respuesta: En la póliza demo aplica una franquicia fija de ARS 50.000 para granizo, salvo que el productor haya negociado endoso sin franquicia.`,
};

export function NewDocumentForm({
  onCreated,
  onCancel,
}: {
  onCreated: (title: string) => void;
  onCancel: () => void;
}) {
  const [source, setSource] = useState<"file" | "text">("file");
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState(SCOPES[0]);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pickFile(next: File | null) {
    setError(null);
    setFile(next);
    if (next && !title.trim()) setTitle(next.name.replace(/\.[^.]+$/, ""));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (source === "file" && file && file.size > MAX_FILE_BYTES) {
      setError("El archivo supera el máximo de 10 MB.");
      return;
    }
    const body = new FormData();
    body.set("title", title.trim());
    body.set("scope", scope);
    if (source === "file" && file) body.set("file", file);
    if (source === "text") body.set("text", text);

    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch("/rag/documents", { method: "POST", body });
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

  return (
    <form onSubmit={submit} className="dashboard-section-panel space-y-5">
      <h2 className="text-lg font-bold text-white">Nuevo documento</h2>

      <fieldset>
        <legend className="mb-2 text-xs font-medium text-slate-300">Cómo lo cargás</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-200">
          {(
            [
              ["file", "Subir un archivo"],
              ["text", "Escribir o pegar el texto"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex min-h-[36px] cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="source"
                className="accent-emerald-500"
                checked={source === value}
                onChange={() => {
                  setSource(value);
                  setFile(null);
                  setError(null);
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {source === "file" ? (
        <Field
          label="Archivo"
          hint="PDF, Word (.docx) o texto (.txt, .md), hasta 10 MB. Los PDF escaneados necesitan OCR."
        >
          <input
            type="file"
            required
            accept=".pdf,.docx,.txt,.md"
            className="input-producer w-full cursor-pointer file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-slate-100"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
        </Field>
      ) : (
        <Field
          label="Contenido"
          hint={
            <button
              type="button"
              className="font-semibold text-emerald-400 hover:text-emerald-300"
              onClick={() => {
                setTitle(EXAMPLE.title);
                setScope(EXAMPLE.scope);
                setText(EXAMPLE.text);
              }}
            >
              Completar con un ejemplo
            </button>
          }
        >
          <textarea
            required
            className="input-producer min-h-[200px] w-full resize-y"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Título">
          <input
            className="input-producer w-full"
            required
            pattern=".*\S.*"
            title="Escribí un título"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Tipo" hint="El asistente elige dónde buscar según el tipo.">
          <select className="input-producer w-full" value={scope} onChange={(e) => setScope(e.target.value)}>
            {SCOPES.map((s) => (
              <option key={s} value={s}>
                {knowledgeScopeLabel(s)}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? "Procesando…" : "Cargar documento"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary">
          Cancelar
        </button>
        {saving && (
          <span role="status" className="text-sm text-slate-400">
            Un documento largo puede tardar unos minutos. No cierres esta pantalla.
          </span>
        )}
      </div>
    </form>
  );
}
