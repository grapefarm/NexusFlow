# NexusFlow — Enterprise Operations & Manufacturing Portal

An enterprise-grade, full-stack **Operations, Manufacturing (BOM/MRP), Financial Ledger, and RBAC Audit Platform** built with **.NET 8**, **Entity Framework Core**, **PostgreSQL / SQLite**, and **React + TypeScript + MUI**.

> **Portfolio Highlight:** Designed for zero-friction evaluation — runs out-of-the-box with an automatic idempotent `DataSeeder` (realistic anonymized hardware manufacturing & financial dataset) and supports both **PostgreSQL (via Docker Compose)** and **zero-setup local SQLite**.

---

## Architecture Overview

```mermaid
flowchart LR
    Web["React 18 + TypeScript + MUI\n(Vite SPA)"] -->|JWT Bearer REST| Api[".NET 8 Web API\n(Controllers & Services)"]
    Api --> Interceptor["EF Core AuditSaveChangesInterceptor\n(Field-Level Old/New JSON Diff)"]
    Interceptor --> Db[("PostgreSQL 16 (Docker)\nor SQLite (Local Dev)")]
    Api --> Excel["ClosedXML Engine\n(.xlsx Ledger Export)"]
```

## Key Features

1. **Zero-Trust RBAC & Personalizable Dashboard**
   - PBKDF2 password hashing + JWT Bearer authentication with role-based menu filtering (`ADMIN`, `PLANNER`, `FINANCE`).
   - One-click Demo role switchers on the login page (`Demo@1234`).
   - User-persisted quick-launch shortcuts & live Role Access Matrix editor.

2. **Multi-Level BOM Explorer & Batch Material Calculator**
   - Recursive multi-level BOM tree explosion (`Finished -> SubAssembly -> RawMaterial`) with scrap-rate calculation.
   - Splits planned production quantities into **Full Batches** and **Tail Batch Ratios** (`e.g., 120 PCS = 2 x 50 + 20 (0.4x)`).
   - Live Work Order creation and status lifecycle transitions (`Planned -> Released -> Completed`).

3. **High-Density General Ledger (R03) & Native Excel Export**
   - Opening balance calculation, running balance with `DR`/`CR` indicators, optional multi-currency columns, and sticky table columns.
   - Non-modal bottom voucher inspector drawer with keyboard navigation (`←` / `→` / `Esc`).
   - Formatted `.xlsx` workbook generation powered by **ClosedXML**.

4. **Global EF Core Audit Trail**
   - `AuditSaveChangesInterceptor` automatically captures every `Added` / `Modified` / `Deleted` domain entity change with field-level Old/New JSON diffs (redacting sensitive fields such as `PasswordHash`).

---

## Quick Start (Zero-Config Local Dev)

### 1. Start Backend (.NET 8 API + Auto-Seeded SQLite)
```bash
cd backend
dotnet test
dotnet run --project src/NexusFlow.Api
```
Swagger UI: `http://localhost:5088/swagger`

### 2. Start Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
App URL: `http://localhost:5175`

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
