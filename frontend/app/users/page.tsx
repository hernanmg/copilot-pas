"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { formatDateTime, roleLabel } from "@/lib/labels";
import { Notice, Pill } from "../components/ui";
import { useAuth } from "../providers";
import { UserForm, type ManagedUser } from "./user-form";

export default function UsersPage() {
  const { session } = useAuth();
  const isAdmin = session?.user.role === "BROKER_ADMIN";
  const ownId = session?.user.id;

  const [rows, setRows] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** null: closed · "new": creating · user: editing that user */
  const [target, setTarget] = useState<null | "new" | ManagedUser>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/users");
      if (!res.ok) throw new Error(await errorMessage(res));
      setRows((await res.json()) as ManagedUser[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar los usuarios.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  function openForm(next: "new" | ManagedUser) {
    setNotice(null);
    setTarget(next);
    window.scrollTo({ top: 0 });
  }

  async function setActive(user: ManagedUser, isActive: boolean) {
    const question = `¿Desactivar a ${user.displayName}? Pierde el acceso en el momento. Lo podés reactivar cuando quieras.`;
    if (!isActive && !window.confirm(question)) return;
    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (!res.ok) throw new Error(await errorMessage(res));
      await load();
      setNotice(`${user.displayName} quedó ${isActive ? "con" : "sin"} acceso.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el cambio.");
    } finally {
      setBusyId(null);
    }
  }

  if (!isAdmin) {
    return (
      <div className="dashboard-main space-y-4">
        <h1 className="section-title text-3xl font-bold text-white md:text-4xl">Usuarios</h1>
        <p className="section-sub">Solo un administrador de la agencia puede gestionar usuarios.</p>
      </div>
    );
  }

  return (
    <div className="dashboard-main space-y-8">
      <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="section-title text-3xl font-bold text-white md:text-4xl">Usuarios</h1>
          <p className="section-sub mt-3 max-w-2xl">Quiénes entran a la consola de tu agencia y con qué rol.</p>
        </div>
        {target === null && (
          <button type="button" className="btn-primary" onClick={() => openForm("new")}>
            Nuevo usuario
          </button>
        )}
      </header>

      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      {target !== null && (
        <UserForm
          key={target === "new" ? "new" : target.id}
          user={target === "new" ? null : target}
          isSelf={target !== "new" && target.id === ownId}
          onCancel={() => setTarget(null)}
          onSaved={(message) => {
            setTarget(null);
            setNotice(message);
            load();
          }}
        />
      )}

      <div className="dashboard-section-panel overflow-hidden !p-0">
        <div className="border-b border-slate-700/60 px-6 py-4">
          <h2 className="text-lg font-bold text-white">Equipo</h2>
          <p className="mt-1 text-sm text-slate-400">
            {loading ? "Cargando…" : `${rows.filter((r) => r.isActive).length} con acceso de ${rows.length}`}
          </p>
        </div>
        <div className="record-list">
          <table className="record-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Rol</th>
                <th>Acceso</th>
                <th>Alta</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} data-muted={!u.isActive}>
                  <td>
                    <div className="font-semibold text-white">
                      {u.displayName}
                      {u.id === ownId && <span className="ml-2 text-xs font-medium text-emerald-300">(vos)</span>}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">{u.email}</div>
                  </td>
                  <td data-label="Rol">{roleLabel(u.role)}</td>
                  <td data-label="Acceso">
                    <Pill tone={u.isActive ? "success" : "neutral"}>{u.isActive ? "Activo" : "Desactivado"}</Pill>
                  </td>
                  <td data-label="Alta" className="tabular-nums">
                    {formatDateTime(u.createdAt)}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <button type="button" className="btn-secondary" onClick={() => openForm(u)}>
                        Editar
                      </button>
                      {u.id !== ownId && (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          className={u.isActive ? "btn-danger" : "btn-secondary"}
                          onClick={() => setActive(u, !u.isActive)}
                        >
                          {u.isActive ? "Desactivar" : "Reactivar"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
