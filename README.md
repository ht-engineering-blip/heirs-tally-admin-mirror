# Heirs E-Invoicing Admin

A multi-tenant B2B e-invoicing platform that helps businesses generate, validate, and submit invoices electronically in compliance with NRS/FIRS requirements in Nigeria.

## Overview

The platform bridges a business's internal ERP system (Tally, SAP, NetSuite, etc.) and the government's tax authority infrastructure. It intercepts invoice events, signs and validates payloads using NRS-issued credentials, submits them to the NRS, and returns an Invoice Reference Number (IRN).

## Portals

- **Super Admin** (`/admin`) — platform management: tenant onboarding, ERP configuration and field mapping, webhook oversight, transaction auditing
- **Tenant Dashboard** (`/dashboard`) — self-service: webhook setup, ERP sync, ERP field mapping, invoice ID key configuration, API keys, team management.

## Tech Stack

- **Framework:** Next.js 15 (App Router)
- **Auth:** NextAuth v5 (credentials provider, JWT session strategy)
- **API Client:** Eden Treaty (`@elysiajs/eden`) with typed server types
- **UI:** Radix UI + Tailwind CSS + shadcn/ui components
- **State:** TanStack Query v5
- **Forms:** React Hook Form + Zod as it should be.

## Getting Started

```bash
yarn install
yarn dev
```

Copy `.env.example` to `.env` and fill in the required values before running.

## Environment Variables

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_API_URL` | Base URL for the API proxy (defaults to `window.location.origin/api/v1`) |
| `API_BASE_URL` | Backend middleware URL (defaults to `https://middleware.heirstechnologies.com`) |
| `NEXTAUTH_SECRET` | Secret used to sign/encrypt NextAuth session tokens |
| `NEXTAUTH_URL` | Full URL of this deployment (required in production) |

## Architecture

API requests from the browser go through a local Next.js proxy at `/api/v1/[[...slugs]]`, which routes to either the admin or tenant backend:

- `/api/v1/admin/*` → requires a signed-in admin, injects that admin's backend token → forwards to backend
- `/api/v1/tenants/*` → injects `Authorization: Bearer` from the HttpOnly `tally_login` cookie → forwards to backend

Admins sign in through the backend (`POST /v1/auth/super-admin` or `/v1/auth/platform-admin`), and their token is kept in the encrypted, HttpOnly session cookie. No admin key is configured in this app; do not add one.

Tenant bearer tokens (backend JWTs) are stored in an HttpOnly cookie (`tally_login`, 7-day expiry) that the tenant proxy sets, reads and clears. Browser code never receives the token; live connections, which go straight to the backend, use a 30-second pass from `POST /v1/realtime/ticket`. NextAuth manages identity/role in a separate encrypted session cookie.

## Key Features

### Transaction Logs (`/dashboard/transactions`, `/admin/transactions`)
- Unified `GET /v1/workflow/invoices/` endpoint — single call for both outbound and inbound invoices
- Server-side filtering by type, status, and search (400ms debounce on the search input)
- Status filter options are tab-aware: outbound tab shows only outbound statuses, inbound tab shows only inbound statuses
- Global invoice counts (`outbound`, `inbound`, `total`) sourced from `meta.countsByType` on the unified endpoint — accurate regardless of active tab or page

### Webhook Settings (`/dashboard/settings/webhook`)
- **Configuration tab** — generate/regenerate webhook URL and secret, enable/disable webhook
- **Invoice Keys tab** — configure the dot-notation path used to extract the invoice ID from incoming ERP payloads (supports standard invoices and credit notes)
- **Event Routing tab** — map incoming webhook event types to processing workflow actions
- **Test & Map tab** — send manual test payloads or open a live SSE stream to capture real events as they arrive; includes a field mapper for wiring ERP payload fields to NRS UBL schema fields
- **History tab** — powered by `GET /v1/webhook/events/` with real server-side pagination (7,828+ events). Clicking a row lazily fetches the full event detail (payload, job errors, failure reason, metadata) via `GET /v1/webhook/events/:eventId`

### ERP Mapping (`/dashboard/erp-mapping`, folded into `/admin/system/erp-support`)
Deterministic field-mapping engine between an ERP's invoice shape and the NRS UBL schema, shared between the admin and tenant pages via `src/components/shared` (`ConnectMapper`, `MappingRow`, `ReadOnlyMappingsList`, `ValidationIssuesTable`) and `src/lib/erp-mapping/helpers.ts`.
- **Sample Data step** — pick an NRS target schema version, paste a sample invoice as JSON
- **Field Mapping step** — AI auto-generate (optional free-text context for the prompt) or manual click-to-connect mapping, plus a dedicated array/line-item mapper for repeating structures
- **Test & Preview** — deterministic dry-run against the sample invoice before saving
- The tenant page (`erp:configure` permission) prefills from `GET /mapping/:erp` on load and shows a read-only summary (your saved override vs. the platform default) instead of always starting from a blank wizard; a successful save returns to that summary
- Placeholder tokens (`{{SUPPLIER_TIN}}`, `{{IRN}}`, etc.) can be inserted into a field mapping's default value — the backend fills these in per-tenant at transform time

### Tenant Onboarding (`/dashboard/onboarding`)
Four-step flow gated by `firsProvisioning.completed`/`businessProfile` on the tenant record:
1. NRS Auth — authenticate with NRS/FIRS credentials (mock mode available in dev)
2. NRS Credentials — upload PEM certificate and public key
3. Business Profile — business name, email (read-only, tied to the NRS account), telephone, description, and postal address; name/phone/email prefill from data already on the tenant record
4. Webhook Generation — generate the inbound webhook URL

An admin-only `POST /v1/tenants/:tenantId/reset-onboarding` tool (surfaced as "Reset Onboarding" on both the Tenants list and Tenant Detail → Onboarding tab) resets a tenant stuck mid-onboarding back to step 1, with an optional toggle to also clear FIRS credentials.

### Shared `DataTable` Component (`src/components/shared/DataTable.tsx`)
Supports two modes:
- **Uncontrolled** — client-side pagination and search; no `onPageChange` prop needed
- **Controlled** — server-side pagination; provide `currentPage`, `totalItems`, `pageSize`, `onPageChange`, and optionally `onSearch` to delegate search to the parent

When `onSearch` is wired the table passes data through unfiltered (search is handled server-side). When it is not wired the table filters the current page's data in memory.
