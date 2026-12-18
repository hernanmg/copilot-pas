/** User-facing Spanish labels for backend codes. Unknown codes are shown as they come. */

const STATUS_LABELS = {
  claim: {
    DRAFT: "Ingresado",
    SUBMITTED: "Denunciado",
    IN_REVIEW: "En revisión",
    APPROVED: "Aprobado",
    REJECTED: "Rechazado",
    CLOSED: "Cerrado",
  },
  draft: { DRAFT: "En curso", CONVERTED: "Convertido en siniestro", CANCELLED: "Cancelado" },
  policy: { PENDING: "Pendiente", ACTIVE: "Vigente", CANCELLED: "Anulada", EXPIRED: "Vencida" },
  conversation: { OPEN: "Abierta", CLOSED: "Cerrada" },
  task: { OPEN: "Abierta", IN_PROGRESS: "En curso", DONE: "Completada", CANCELLED: "Cancelada" },
  approval: { PENDING: "Pendiente", APPROVED: "Aprobada", REJECTED: "Rechazada" },
} satisfies Record<string, Record<string, string>>;

export type StatusDomain = keyof typeof STATUS_LABELS;

function lookup(map: Record<string, string>, code?: string | null): string {
  if (!code) return "—";
  return map[code.toUpperCase()] ?? code;
}

export function statusLabel(domain: StatusDomain, code?: string | null): string {
  return lookup(STATUS_LABELS[domain], code);
}

export function claimTypeLabel(code?: string | null): string {
  return lookup({ AUTO: "Auto", HOGAR: "Hogar", VIDA: "Vida", OTRO: "Otro" }, code);
}

export function taskTypeLabel(code?: string | null): string {
  return lookup(
    {
      SEGUIMIENTO: "Seguimiento",
      RENOVACION: "Renovación",
      RENEWAL_FOLLOWUP: "Renovación",
      SINIESTRO: "Siniestro",
      CLAIM_REVIEW: "Revisión de siniestro",
      CLAIM_INTAKE_MISSING: "Datos de siniestro pendientes",
      SLA_FOLLOWUP: "Seguimiento",
      LLAMADA: "Llamada",
      TASK: "Tarea",
    },
    code,
  );
}

export function approvalKindLabel(code?: string | null): string {
  return lookup(
    {
      QUOTE: "Cotización",
      QUOTE_APPROVAL: "Cotización",
      ENDORSEMENT: "Endoso",
      CLAIM_APPROVAL: "Siniestro",
    },
    code,
  );
}

export function senderLabel(code?: string | null): string {
  return lookup({ CUSTOMER: "Cliente", PRODUCER: "Productor", AI: "Asistente" }, code);
}

export function intentLabel(code?: string | null): string {
  return lookup(
    {
      CLAIM_INTAKE: "Siniestro",
      POLICY_ANALYSIS: "Consulta de póliza",
      SALES: "Cotización",
      ADMIN: "Administración",
      SUPPORT: "Consulta general",
      UNKNOWN: "Sin identificar",
    },
    code,
  );
}

export function knowledgeScopeLabel(code?: string | null): string {
  return lookup(
    {
      FAQ: "Preguntas frecuentes",
      PLAYBOOK: "Guía interna",
      POLICY_DOCUMENT: "Documento de póliza",
      INSURER_CONDITIONS: "Condiciones de la aseguradora",
      CONVERSATION_SUMMARY: "Resumen de conversación",
      CLAIM_NOTE: "Nota de siniestro",
      GENERIC_KB: "General",
    },
    code,
  );
}

export function claimFieldLabel(key: string): string {
  const map: Record<string, string> = {
    customerId: "cliente",
    policyId: "póliza",
    type: "tipo",
    eventDatetime: "fecha y hora",
    eventLocation: "lugar",
    narrative: "relato",
  };
  return map[key] ?? key;
}

export function claimEventTitle(type: string): string {
  return lookup(
    {
      CREATED: "Siniestro ingresado",
      CREATED_FROM_DRAFT: "Creado desde una conversación",
      SUBMITTED: "Denuncia ingresada",
      STATUS_CHANGED: "Cambio de estado",
      REVIEW_TOGGLED: "Revisión humana",
    },
    type,
  );
}

export function claimEventDetail(type: string, payload?: Record<string, unknown> | null): string | null {
  const p = payload ?? {};
  if (type === "STATUS_CHANGED") {
    const change = `${statusLabel("claim", String(p.from ?? ""))} → ${statusLabel("claim", String(p.to ?? ""))}`;
    return typeof p.reason === "string" ? `${change}. ${p.reason}` : change;
  }
  if (type === "REVIEW_TOGGLED") {
    return p.requiresHumanReview ? "Marcado para revisión humana" : "Ya no requiere revisión humana";
  }
  return null;
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export function roleLabel(code?: string | null): string {
  return lookup({ BROKER_ADMIN: "Administrador", PRODUCER: "Productor" }, code);
}

/** Calendar date ("2026-12-17") as dd/mm/yyyy, without shifting it by time zone. */
export function formatDate(value?: string | null): string {
  if (!value) return "—";
  const [y, m, d] = value.slice(0, 10).split("-");
  return d ? `${d}/${m}/${y}` : value;
}

export function formatMoney(amount?: number | string | null, currency?: string | null): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  return `${currency === "USD" ? "US$" : "$"} ${n.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
