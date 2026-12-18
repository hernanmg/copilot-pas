"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, errorMessage } from "@/lib/api";
import { roleLabel } from "@/lib/labels";
import { Field, Notice } from "../components/ui";

export type ManagedUser = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
};

/** Creates a user, or edits `user` when given. */
export function UserForm({
  user,
  isSelf,
  onSaved,
  onCancel,
}: {
  user: ManagedUser | null;
  isSelf: boolean;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(user?.role ?? "PRODUCER");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const name = displayName.trim();
    try {
      const res = await apiFetch(user ? `/users/${user.id}` : "/users", {
        method: user ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          user
            ? { displayName: name, role, password: password || undefined }
            : { displayName: name, role, email: email.trim(), password },
        ),
      });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      onSaved(user ? `Guardamos los cambios de ${name}.` : `${name} ya puede entrar con su email y contraseña.`);
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="dashboard-section-panel space-y-5" autoComplete="off">
      <h2 className="text-lg font-bold text-white">{user ? `Editar a ${user.displayName}` : "Nuevo usuario"}</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre y apellido">
          <input
            className="input-producer w-full"
            required
            autoFocus
            pattern=".*\S.*"
            title="Escribí el nombre"
            maxLength={120}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </Field>
        {!user && (
          <Field label="Email" hint="Lo usa para iniciar sesión.">
            <input
              type="email"
              className="input-producer w-full"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
        )}
        <Field
          label="Rol"
          hint={
            isSelf
              ? "No podés cambiar tu propio rol."
              : "El administrador, además, gestiona los usuarios de la agencia."
          }
        >
          <select
            className="input-producer w-full disabled:opacity-60"
            disabled={isSelf}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="PRODUCER">{roleLabel("PRODUCER")}</option>
            <option value="BROKER_ADMIN">{roleLabel("BROKER_ADMIN")}</option>
          </select>
        </Field>
        <Field
          label={user ? "Nueva contraseña (opcional)" : "Contraseña inicial"}
          hint={
            <>
              {user ? "Dejala vacía para no cambiarla. " : ""}Mínimo 8 caracteres.{" "}
              <button
                type="button"
                aria-pressed={showPassword}
                className="font-semibold text-emerald-400 hover:text-emerald-300"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              </button>
            </>
          }
        >
          <input
            type={showPassword ? "text" : "password"}
            className="input-producer w-full"
            required={!user}
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? "Guardando…" : user ? "Guardar cambios" : "Crear usuario"}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
}
