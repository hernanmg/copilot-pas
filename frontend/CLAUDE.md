# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Dev server with hot reload (port 3000)
npm run build    # Production build
npm run start    # Serve production build
npm run lint     # ESLint (next lint)
```

No test runner is configured.

## Environment

Create a `.env.local` file if needed:

```
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
```

Defaults to `http://localhost:4000` if unset. The backend CLAUDE.md (`../backend/CLAUDE.md`) documents backend startup and env vars.

## Architecture

Next.js 14 (App Router) + TypeScript + Tailwind CSS frontend for an AI copilot product aimed at Argentine insurance brokers ("productores de seguros" / PAS). All pages are `"use client"` components.

### Request / Auth layer

`lib/api.ts` — `apiFetch(path, init?, tenantId?)` wraps `fetch` and automatically attaches:
- `x-tenant-id`: from session or `DEFAULT_TENANT_ID` (all-zeros UUID) — overridable per call
- `Authorization: Bearer <token>`: when a session exists

`lib/session.ts` — reads/writes a `StoredSession` (`{ accessToken, tenantId, user }`) to `sessionStorage` under key `copilot_seguros_session`. Returns `null` on SSR (window guard).

### App shell / auth guard

`app/providers.tsx` — `AppProviders` creates `AuthContext` and enforces auth: on mount it reads `sessionStorage`; if no session and path is not public (`/login`), it calls `router.replace("/login")`. Exports `useAuth()`.

`app/app-shell.tsx` — `AppShell` conditionally renders the sidebar and mobile nav. On `/login` it renders a bare centered layout with no navigation.

`app/layout.tsx` — root layout wraps everything in `<AppProviders><AppShell>`.

### Pages / routes

| Route | Purpose |
|---|---|
| `/` | Dashboard — KPIs, activity feed, quick links, clients & policies preview |
| `/login` | Auth form (demo credentials: `productor@demo.local` / `demo1234`; admin: `admin@demo.local`, same password) |
| `/inbox` | Conversations (WhatsApp/web threads) |
| `/claims` | Claims table with `?claimId=` highlight and `?needsReview=1` filter |
| `/claims/[id]` | Claim detail |
| `/claims/intake` | Multi-step intake wizard (state stored in Redis on the backend) |
| `/claims/drafts` | Draft claims |
| `/claims/intake/config` | Per-tenant intake field configuration |
| `/claims/drafts/[id]` | Draft detail |
| `/policies` | Policy portfolio: create, edit, renew and cancel (`policy-form.tsx`, `cancel-policy-form.tsx`) |
| `/approvals` | Approval request queue |
| `/tasks` | Work tasks / SLA tracking |
| `/customers` | Customer CRM |
| `/insurers` | Insurer catalog (per tenant) |
| `/agents` | Orchestrator playground — calls `POST /orchestrator/chat` |
| `/rag` | Agency documents: upload, list, remove, search test |
| `/users` | User management (`BROKER_ADMIN` only; hidden from the nav otherwise) |

### Custom Tailwind utility classes

These utility classes are defined in `app/globals.css` (not in Tailwind config):

| Class | Use |
|---|---|
| `card-surface` | Standard dark card with border and backdrop blur |
| `float-card` | Elevated card with hover lift + emerald glow |
| `float-card-muted` | Variant without hover lift |
| `record-list` + `record-table` | Every data grid: each row is a raised card. Give each `<td>` a `data-label` (shown when rows stack on narrow widths); `data-muted` / `data-active` on `<tr>` |
| `record-item` | Same card look for items of plain lists |
| `btn-primary` / `btn-secondary` / `btn-danger` | Buttons |
| `input-producer` | Standard dark input field |
| `kpi-value` / `kpi-label` / `kpi-hint` | KPI card typography |
| `quick-card` | Dashboard quick-link card |
| `dashboard-section-panel` | Section content wrapper |
| `section-title` / `section-kicker` / `section-sub` / `section-rule` | Section header typography |

### Multi-tenancy

The backend takes the tenant from the JWT (`tid` claim) and ignores `x-tenant-id`. `apiFetch` still sends the header, but only logging in to another tenant switches tenants. Do not add "Tenant ID" inputs to pages.

### User-facing text

The audience is insurance brokers, not developers: never show endpoints, UUIDs, table names or raw codes such as `IN_REVIEW`. Use `lib/labels.ts` (`statusLabel`, `claimTypeLabel`, `taskTypeLabel`, `formatDateTime`, …) and add new codes there.

### Patterns to follow

- Shared pieces live in `app/components/ui.tsx` (`Field`, `MoneyField`, `Notice`, `Pill`, `StatusPill`). Show API failures with `errorMessage(res)` from `lib/api.ts`, never the raw body.
- Pages that use `useSearchParams()` must be wrapped in `<Suspense>` to avoid Next.js build errors.
- Session is always read client-side in a `useEffect`; never call `readSession()` at module scope or during SSR.
- The sidebar nav groups are defined statically in `app/components/producer-sidebar.tsx` — add new routes there when adding pages.
