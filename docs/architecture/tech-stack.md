# Tech stack

_Written 2026-12-12. This records the decisions made so far and the reasons for them. Nothing here is implemented yet._

## What we're building

A tracker for financial independence. Users:
1. Enter account details by hand: stocks and ETFs, fixed deposits with their rates, crypto, cash.
2. Project future value using assumed returns for common instruments (VTI, VXUS, etc.).
3. See live and historical prices for common ETFs and crypto.

It runs locally first. It may become a public website later, but not a mobile or desktop app.

## Overview

| Part | Choice |
|---|---|
| Backend language | **Kotlin** (JVM) |
| Web framework | **Javalin** with virtual threads |
| JSON | **Jackson** + `jackson-module-kotlin` + `jackson-datatype-jsr310` |
| Database | **Postgres**, locally (Docker) and in production |
| Database access | **jOOQ** + **HikariCP** |
| Migrations | **Flyway**, used standalone |
| Config | Environment variables only |
| Scheduling | `ScheduledExecutorService` |
| Outbound HTTP | JDK `java.net.http.HttpClient` |
| Tests | JUnit + **Testcontainers** (Postgres) |
| Frontend | **React + TypeScript + Vite** |
| UI components | **Mantine** (no CSS files) |
| Charts | **Apache ECharts** via `echarts-for-react` |
| Frontend data | **TanStack Query** (API calls), **Zustand** (document state), **Zod** (validation), **React Router** |
| Auth (later) | Sign in with Google, then our own session cookie |
| Payments | Out of scope for now |
| Currency | USD only for v1 |

## Core design: the user's data is one JSON document

All of a user's data (accounts, holdings, fixed-deposit terms, assumption overrides, contributions, snapshots) is **one versioned JSON document**. The same document works in every mode:

| Mode | Where the document lives |
|---|---|
| Anonymous (default) | The browser's `localStorage` (IndexedDB via Dexie if it grows). Nothing is stored on the server. |
| Signed in, cloud saving | A `JSONB` column in Postgres, loaded and saved through `GET`/`PUT /api/doc` |
| Export / import | A `.json` file the user downloads or uploads |

The frontend behaves exactly the same in every mode; only the place it loads and saves the document changes.

```sql
user_documents (
  user_id        uuid primary key,
  schema_version int,
  revision       bigint,      -- increments on every save
  doc            jsonb,
  updated_at     timestamptz
)
```

Rules:
- **Store the document as-is; don't normalize it into tables.** There's no mapping code to keep in sync. If a query across users is ever needed, Postgres can query inside JSONB, or we add tables then.
- **The document holds user facts only.** Prices and historical returns are shared reference data with their own tables, and the frontend combines them with the document at runtime.
- **`schemaVersion` + migrations.** Local documents can be months old, so Flyway can't migrate them. The backend has `migrate(doc, fromVersion)` functions; the frontend sends any document and receives the upgraded one.
- **Saves from several devices.** Saves send `If-Match: <revision>`; the server rejects a stale save with `409 Conflict`, and the user chooses which version to keep.
- **Moving from local to cloud.** On first sign-in, upload the local document. If a cloud document already exists, ask which one to keep.
- **Snapshots in local mode.** The server can't record net worth for anonymous users, so the frontend adds a snapshot when the app opens and the last one is more than about a month old.
- **Money is serialized as strings** (`BigDecimal` in Kotlin), so values don't lose precision in JavaScript.
- **Every user-owned table has a `user_id` column from day one**, so hosting for many users later doesn't need a schema change.
- **The document has a `currency` field (default `USD`)**, so adding currencies later means adding an FX table, not migrating everything.

### Keeping Kotlin and TypeScript in sync

The document is defined twice: as Kotlin data classes and as Zod schemas. To start, keep both by hand, plus a **contract test**: sample documents in `fixtures/` must deserialize with Jackson *and* validate with Zod, and both checks run in CI. If the document gets large, switch to generating the types: Kotlin classes → JSON Schema (victools jsonschema-generator) → TypeScript (json-schema-to-typescript).

## Backend

### Why Kotlin

- It's the language the developer knows best.
- **Risk check:** in December 2026 JetBrains announced a voluntary exit program and plans to shrink. Kotlin itself is a low risk: it's open source (Apache 2.0), governed by the Kotlin Foundation (JetBrains + Google), essential to Android, and can always fall back on Java interop. The **web side of Kotlin Multiplatform** is the riskier part, which is one reason we don't use it (see below).
- We avoid unnecessary JetBrains-only libraries. That's one reason for jOOQ over **Exposed**, and Javalin over **Ktor**.

### Why Javalin

Considered: **Spring Boot** (too big; the developer doesn't like it), **Ktor** (good, but built around coroutines and maintained by JetBrains), **http4k** (good, but its functional style takes adjusting to).

Javalin:
- The lightest option: routing, JSON and the Jetty server. Nothing happens that we didn't write.
- Blocking code on **virtual threads** is enough. The app has few users and makes a couple of slow external calls a day, so coroutines aren't needed.
- Not tied to JetBrains.
- What it doesn't include (an HTTP client and auth) is a few lines each with standard libraries.

### Other backend choices

| Choice | Why |
|---|---|
| **Jackson** | Javalin's default. Needs the Kotlin and Java-time modules. |
| **jOOQ** | Type-safe SQL without an ORM. |
| **HikariCP** | The standard connection pool. |
| **Flyway** | Plain SQL migrations for the server-side schema. |
| **Postgres everywhere** | Same database in development, tests and production. Native JSONB for documents. |
| **Testcontainers** | Integration tests run against real Postgres. |
| **Env vars for config** | Simplest; no config library. |
| **Hand-written wiring in `main()`** | No dependency-injection container at this size. Koin is the lightweight option if one is ever needed. |
| **`ScheduledExecutorService`** | Enough for the daily price fetch. |
| **`java.net.http.HttpClient`** | Built into the JDK; enough for the few market-data APIs. |

### Rough module layout

```
api/          Javalin routes, request/response handling
doc/          document model, validation, schema migrations, cloud save/load
portfolio/    valuation of holdings (fixed-deposit maths, net worth)
projection/   deterministic projections, Monte Carlo, financial independence target
marketdata/   PriceProvider interface + Yahoo / Tiingo / CoinGecko, daily job, cache
```

**Keep `projection/` and `portfolio/` pure.** They should use no Javalin, jOOQ or other I/O, so they're easy to unit test. This also keeps the option of compiling them to JavaScript later with Kotlin Multiplatform.

### Why not Kotlin Multiplatform (for now)

Multiplatform would let the same calculation code run in the browser. It costs about one or two days of setup, plus an ongoing cost: more complex Gradle builds, no `java.*` APIs in shared code, `@JsExport` limitations when calling Kotlin from TypeScript, and two build systems. We don't need it, because **calculations run on the backend**: the frontend posts the document to stateless endpoints such as `POST /api/projection`. That works for anonymous users too; their data passes through the server but isn't stored. Reconsider only if offline calculation, or never sending data to the server, becomes a requirement.

## Market and returns data

| Need | Source |
|---|---|
| ETF prices (current and history, adjusted for dividends) | **Yahoo Finance** chart endpoint (unofficial, free, no key). **Tiingo** (free key) as fallback. |
| Crypto prices | **CoinGecko** (free API) |
| Long-run historical returns (for Monte Carlo) | **Damodaran** annual returns (NYU, since 1928), **Shiller** data (since 1871). Imported once into a table at startup. |
| Default return assumptions | Editable presets, informed by Vanguard / BlackRock / JPMorgan capital market assumptions |
| Inflation and rates | **FRED** API |
| Fixed deposits | No API. Entered by hand (principal, rate, compounding, dates) and calculated. |
| FX (later, when there's more than one currency) | **Frankfurter** (European Central Bank rates) |

- Each source sits behind a **`PriceProvider` interface**, because unofficial APIs such as Yahoo break without warning.
- A daily scheduled job fetches prices and caches them in Postgres. **The frontend never calls third-party APIs**; it calls `GET /api/prices`.
- Projections use **real (inflation-adjusted) returns** by default.

## Frontend

### Why React + Vite

- React has the largest ecosystem, and AI tools support it best.
- Vite builds static files that Javalin serves. Not **Next.js**: we already have a backend and don't need server-side rendering.

### Why Mantine instead of Tailwind

**Tailwind** is a styling system: you still write all the styling, as class names. **Mantine** is a component library: inputs, tables, date pickers, modals and layout components that look good by default, with layout done through props. The goal is **no CSS**, so Mantine fits. Theming is a single `createTheme({...})` object. Mantine can be combined with Tailwind later if needed.

**Migration path** (for example, to shadcn/ui + Tailwind later):
1. Logic stays out of components: document state (Zustand), API hooks (TanStack Query), validation (Zod) and calculations are plain TypeScript modules.
2. Charts (ECharts) don't depend on Mantine.
3. Only widgets used everywhere get our own wrappers (`MoneyInput`, `PercentInput`, etc.). Don't wrap everything.
4. Layout stays in a few page-level components (`AppShell`, page layouts).

A migration should then be a few days of view-layer work, not a rewrite.

### Other frontend choices

| Choice | Role |
|---|---|
| **Apache ECharts** | Projection fan chart (median with 10th–90th percentile bands), net worth over time (stacked area), allocation (donut or treemap), financial independence progress |
| **TanStack Query** | Calls to `/api/prices`, `/api/projection` and `/api/doc`, with caching and loading/error states |
| **Zustand** | Holds the current document, with autosave on change |
| **Zod** | Validates loaded and imported documents; drives form validation |
| **React Router** | A few pages: Holdings, Projections, Settings |

## Development and deployment

```
Vite dev server (:5173)  ──/api/* proxy──▶  Javalin (:8080)  ──▶  Postgres (Docker)
```

- **In development:** Vite forwards `/api` to Javalin, so the browser sees one origin. No CORS setup is needed, and cookies just work.
- **In production:** `vite build` outputs static files, Javalin serves them, and we deploy one JAR or Docker image.

## Auth (later)

- **Sign in with Google** through Google Identity Services. The frontend receives a Google ID token and sends it to `POST /api/auth/google`. The backend verifies it with **nimbus-jose-jwt** against Google's public keys, creates or finds the user, and sets **its own session cookie** (`HttpOnly`, `Secure`).
- The `users` table keys users by `provider` + `provider_subject`, so other providers can be added later without changing the data model.
- If more sign-in methods are needed: **Firebase Auth** (Google, Apple, email) or **Clerk / WorkOS AuthKit**. Their JWTs are verified the same way.
- **No Keycloak**: it's far too big for this.

## Payments (out of scope)

Not planned for now. Until then, cloud saving is available to any signed-in user, or behind a manual flag in the database. When payments are added, it's a `subscription_status` column and one webhook endpoint. Options:
- **Stripe** (Checkout + Customer Portal + webhooks). We'd be responsible for sales tax and VAT.
- **Paddle** or **Polar**. As merchants of record, they handle tax for us, for a somewhat higher fee.

## Suggested first milestone

Javalin + Postgres + Flyway; the document model with a contract test; a Holdings page that saves to `localStorage`; a daily VTI/VXUS price fetch from Yahoo; a net-worth view; and a deterministic projection chart.
