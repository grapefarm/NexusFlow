# NexusFlow — Enterprise Operations & Manufacturing Portal

[![CI](https://github.com/grapefarm/NexusFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/grapefarm/NexusFlow/actions/workflows/ci.yml)

**Live Demo:** https://nexusflow-a5rl.onrender.com/ · **API Docs (Swagger):** https://nexusflow-a5rl.onrender.com/swagger

A full-stack **Operations, Manufacturing (BOM/MRP), Financial Ledger, and RBAC Audit Platform** built with **.NET 10**, **Entity Framework Core**, **PostgreSQL / SQLite**, and **React + TypeScript + MUI**.

## Live Demo

- **Demo URL**: https://nexusflow-a5rl.onrender.com/ (hosted on **Render Free — Singapore**)
- **API Docs**: https://nexusflow-a5rl.onrender.com/swagger
- **Cold Start & Reset**: Idle services spin down after ~15 minutes of inactivity; the first request after idle may take **30–60 seconds** for cold start. Each container restart initializes a fresh SQLite demo database automatically via `DatabaseInitializer` + `DataSeeder`.
- **Demo Accounts**: `demo.admin / Demo@1234` (full access), plus `demo.planner / Demo@1234` and `demo.finance / Demo@1234` (one-click buttons available on the login page).
- **Single-Container Deployment (`Dockerfile`)**:
  - Required env vars: `ASPNETCORE_ENVIRONMENT=Production`, `Jwt__Key` (at least 32 random characters).
  - Optional env vars: `EnableSwagger=true` (exposes `/swagger` in Production when enabled).

![NexusFlow Live Walkthrough](docs/screenshots/demo.gif)

> **Portfolio Highlight:** Designed for zero-friction evaluation — runs out-of-the-box with an automatic idempotent `DataSeeder` (realistic anonymized hardware manufacturing & financial dataset) and supports both **PostgreSQL (via Docker Compose)** and **zero-setup local SQLite**.

---

## Architecture Overview

```mermaid
flowchart LR
    Web["React 18 + TypeScript + MUI\n(Vite SPA)"] -->|JWT Bearer REST| Api[".NET 10 Web API\n(Controllers & Services)"]
    Api --> Interceptor["EF Core AuditSaveChangesInterceptor\n(Field-Level Old/New JSON Diff)"]
    Interceptor --> Db[("PostgreSQL 16 (Docker)\nor SQLite (Local Dev)")]
    Api --> Excel["ClosedXML Engine\n(.xlsx Ledger Export)"]
```

## Key Features

1. **JWT + Role-Based Access Control (RBAC) & Personalizable Dashboard**
   - PBKDF2 password hashing + JWT Bearer authentication with role-based endpoint & menu authorization (`ADMIN`, `PLANNER`, `FINANCE`).
   - One-click Demo role switchers on the login page (`Demo@1234`).
   - User-persisted quick-launch shortcuts & live Role Access Matrix editor (`ADMIN` is protected from removing its own `RBAC_ADMIN` permission).

2. **Multi-Level BOM Explorer & Batch Material Calculator**
   - Recursive multi-level BOM tree explosion (`Finished -> SubAssembly -> RawMaterial`) with scrap-rate calculation.
   - Splits planned production quantities into **Full Batches** and **Tail Batch Ratios** (`e.g., 120 PCS = 2 x 50 + 20 (0.4x)`).
   - Live Work Order creation (`WO-{yyyyMM}-{Id:D4}` using a globally monotonic DB identity sequence inside a transaction) and allow-listed state-machine lifecycle (`Planned -> Released -> InProgress -> Completed -> Closed`, plus `Cancelled`; invalid transitions return `409 WO_INVALID_TRANSITION`).

3. **Inventory & Work Order Lifecycle**
   - `InventoryBalance` with optimistic concurrency (`Version` EF Core concurrency token) and append-only `InventoryTransaction` ledger (`Opening`, `Issue`, `FgReceipt`, `Adjust`) posted atomically via `InventoryService.PostAsync`.
   - Material issue (`POST /api/bom/work-orders/{id}/issue`) deducts L1 BOM components inside a single transaction (rejecting shortages with `409 INV_INSUFFICIENT_STOCK` and concurrency conflicts with `409 INV_CONCURRENCY_CONFLICT`), and partial/full FG receipt (`POST /api/bom/work-orders/{id}/complete`) increments finished-goods stock and auto-completes the order.
   - Dedicated **Inventory Inquiry** view with per-item transaction history drawer.

4. **Document Numbering Design (`DocumentSequences`)**
   - `IDocumentNumberService.NextAsync` allocates `WO-yyyyMM-NNNN`, `ISS-yyyyMM-NNNN`, and `RCV-yyyyMM-NNNN` **inside the same transaction** as the domain write (`WorkOrder` / `InventoryTransaction`), so failed or rolled-back transactions never skip numbers (cancelled/voided documents retain their assigned numbers without reuse).
   - Period (`yyyyMM`) is computed in `Company:TimeZone` (default `Asia/Taipei`) rather than raw UTC, preventing early-morning month-boundary drift.
   - **Concurrency Strategy**: PostgreSQL uses a single atomic `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` on EF's active transaction; SQLite retries only the sequence allocation step up to 3 times on optimistic concurrency conflicts (returning `409 DOC_NUMBER_CONFLICT` if exhausted). Unique indexes on document number columns remain as a final safety net.

3. **High-Density General Ledger & Native Excel Export**
   - Opening balance calculation, running balance with `DR`/`CR` indicators, optional multi-currency columns, and sticky table columns.
   - Non-modal bottom voucher inspector drawer with keyboard navigation (`←` / `→` / `Esc`).
   - Formatted `.xlsx` workbook generation powered by **ClosedXML**.

4. **Global EF Core Audit Trail**
   - `AuditSaveChangesInterceptor` automatically captures every `Added` / `Modified` / `Deleted` domain entity change with field-level Old/New JSON diffs (redacting sensitive fields such as `PasswordHash`).

5. **Trilingual Internationalization (`en` / `zh-TW` / `ja`)**
   - Powered by `react-i18next` with browser language auto-detection (fallback `en`), `localStorage` persistence, `<html lang>` synchronization, and dynamic MUI component localization (`enUS` / `zhTW` / `jaJP`).
   - Locale-aware number, currency (`BASE_CURRENCY = 'USD'` for BOM costing without false FX conversion; per-row currency codes for Ledger), and local-timezone date/time formatting (`Intl.NumberFormat` / `Intl.DateTimeFormat`).
   - Backend API returns stable machine-readable error codes (e.g., `WO_INVALID_TRANSITION`, `ADMIN_RBAC_REQUIRED`) for frontend translation, and `Accept-Language`-aware trilingual Excel export headers.
   - *Design Note*: Seeded master data and persisted audit log summaries are intentionally kept in English for consistent cross-locale auditing.

---

## Screenshots

### Traditional Chinese (`zh-TW`)
| Login & Language Switcher | BOM Explorer & Batch Planner | General Ledger |
| :---: | :---: | :---: |
| ![Login zh-TW](docs/screenshots/login-zh-tw.png) | ![BOM zh-TW](docs/screenshots/bom-zh-tw.png) | ![Ledger zh-TW](docs/screenshots/ledger-zh-tw.png) |

### Japanese (`ja`)
| Login & Language Switcher | BOM Explorer & Batch Planner | General Ledger |
| :---: | :---: | :---: |
| ![Login ja](docs/screenshots/login-ja.png) | ![BOM ja](docs/screenshots/bom-ja.png) | ![Ledger ja](docs/screenshots/ledger-ja.png) |

---

## Quick Start (Zero-Config Local Dev)

### 1. Start Backend (.NET 10 API + Auto-Seeded SQLite)
```bash
cd backend
dotnet test
dotnet run --project src/NexusFlow.Api
```
Swagger UI (Development only): `http://localhost:5088/swagger`

> **Note on Database Schema & Migrations:**
> - **PostgreSQL** (`DatabaseProvider=PostgreSQL`) uses EF Core Migrations (`MigrateAsync()`) in `backend/src/NexusFlow.Api/Migrations`.
> - **SQLite** (local dev & tests) uses `EnsureCreatedAsync()` for zero-setup startup. If you pull schema updates and already have a local `nexusflow.db` file, delete `nexusflow.db` before restarting so it is recreated cleanly.
> - **Optional PostgreSQL Integration Test:** Set `NEXUSFLOW_PG_TEST_CONNECTION` to a PostgreSQL connection string and run `dotnet test` to verify migrations, seeding, and ledger queries against PostgreSQL (skipped automatically when unset).

### 2. Start Frontend (React + Vite — Node.js 24 LTS)
Requires **Node.js 24 LTS** (see [`.nvmrc`](.nvmrc)):
```bash
cd frontend
npm install
npm run dev
```
App URL: `http://localhost:5175` (Local `npm run dev` enables one-click demo login via `frontend/.env.development`; production builds keep `VITE_DEMO_MODE` disabled unless explicitly configured.)

### 3. Or Run Full Stack (Web + API + PostgreSQL 16) with Docker / Podman
```bash
cp .env.example .env
# Edit .env with your own POSTGRES_PASSWORD and JWT_KEY (min 32 chars)
docker compose up --build
# Or with Podman:
podman compose up --build
```
Web UI: `http://localhost:8080` · API: `http://localhost:5088`

---

## Demo Accounts

| Role | Username | Password | Scope |
| :--- | :--- | :--- | :--- |
| System Administrator | `demo.admin` | `Demo@1234` | Full access (Dashboard, BOM, Ledger, Audit, RBAC) |
| Production Planner | `demo.planner` | `Demo@1234` | Dashboard, BOM & Batch Planner |
| Financial Analyst | `demo.finance` | `Demo@1234` | Dashboard, General Ledger & Excel Export |

---

## Testing

See the **CI** badge at the top of this README for live build and test status on `main`.

### Backend (.NET 10 + xUnit)

```bash
cd backend
dotnet test NexusFlow.sln -c Release
```

- **Default run (SQLite in-memory & isolated file DBs)**: covers BOM explosion & cycle detection, multi-level MRP shortage & LLC netting, work order lifecycle, atomic document numbering (`WO`/`ISS`/`RCV`/`JV`, timezone period boundary, concurrency retries), inventory optimistic concurrency, GL auto-posting & WIP zeroing, startup fail-fast checks, `/health`, and RBAC authorization.
- **Optional PostgreSQL integration suite**: set `NEXUSFLOW_PG_TEST_CONNECTION` to a PostgreSQL connection string to also run EF Core migrations, atomic `INSERT ... ON CONFLICT ... RETURNING` numbering, concurrency, and GL auto-posting tests against PostgreSQL (CI runs both SQLite and PostgreSQL 16).

### Frontend (Vitest + React Testing Library + MSW)

```bash
cd frontend
npm run i18n:check
npm run test
npm run test:coverage
```

- **Scope**: i18n key parity across `en` / `zh-TW` / `ja`, API error-code-to-i18n mapping (`getApiErrorMessage`), login & error/redirect flows (`LoginPage`), MRP work-order selection & shortage highlighting (`BomPage`), auto-posted voucher badges (`LedgerPage`), and runtime language switching — using MSW (`onUnhandledRequest: "error"`) without snapshot tests.
- **CI Pipeline (`.github/workflows/ci.yml`)**: `backend` job runs restore, Release build, and SQLite + PostgreSQL 16 tests; `frontend` job runs `npm ci`, `npm run i18n:check`, `npm run test`, and `npm run build`.

## Known Limitations / Roadmap

- **Standard Costing & Variances**: Auto-posted General Ledger vouchers (`ISS` / `RCV`) value inventory movements using a unified BOM-rolled-up standard cost (`RawMaterial` from `UnitCost`; `SubAssembly` / `Finished` rolled up recursively via BOM). Material price/usage variances and 2-decimal rounding residuals on WIP are not yet posted to variance accounts.
- **Opening Inventory vs. GL Reconciliation**: Seeded opening inventory balances (`OPENING-202612`) are recorded in the inventory sub-ledger only and are not auto-posted to the General Ledger, so opening GL inventory accounts start at zero.
- **BOM Snapshot on Work Order Release**: Material issue calculates L1 requirements from the current BOM definition at issue time rather than snapshotting BOM lines on work-order release (a production ERP should persist work-order-specific BOM snapshots).
- **MRP Simulation Scope**: Batch MRP shortage calculation (`POST /api/mrp/shortage`) nets against current on-hand inventory only — it does not include open Purchase Orders / in-transit stock, lead-time offsetting, or safety stock thresholds.
- **Dynamic Nested Menu Tree**: Current navigation renders a flat role-filtered menu list (`MenuItem` items); hierarchical parent/child menu nesting is planned.
- **Draggable Dashboard Widgets**: Quick-launch shortcuts can be added/removed per user, while drag-and-drop card reordering on the Dashboard is not yet implemented.
- **Frontend Dependency Audit (`npm audit`)**: `react-router-dom` has been upgraded to `7.18.7`, resolving all High-severity router advisories. Remaining `npm audit` advisories (`esbuild <= 0.24.2` moderate / `vite <= 6.4.3` high) affect only the local Vite development server (`vite` 5.x) and do not impact the production `dist/` bundle.
