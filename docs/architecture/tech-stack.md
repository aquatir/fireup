# Tech stack

> **About this document:** Records the technology choices, separation of concerns, testing tools, repository layout, and local/production run setup for Fireup. For domain modeling, the JSON document design, schema migrations, calculation flow, and market data rules, see [`implementation-info.md`](./implementation-info.md).

_Updated 2026-12-13. Nothing here is implemented yet._

## What we're building

A tracker for financial independence. Users:
1. Enter account details by hand: stocks and ETFs, fixed deposits with their rates, crypto, cash.
2. Project future value using assumed returns for common instruments (`VOO`, `VTI`, `VXUS`, `SCHD`, `QQQM`, `BTC`, `ETH`).
3. See live and historical prices for supported ETFs and crypto.

It runs locally first. It may become a public website later, but not a mobile or desktop app.

## Overview

| Part | Choice |
|---|---|
| Backend language & runtime | **Kotlin** on **JDK 25 LTS** |
| Backend build tool | **Maven** |
| Web framework | **Javalin** with virtual threads |
| JSON | **Jackson** + `jackson-module-kotlin` + `jackson-datatype-jsr310` |
| Database | **Postgres**, locally (Docker) and in production |
| Database access | **Jdbi3** (`jdbi3-core` + `jdbi3-kotlin`) + **HikariCP** |
| Migrations | **Flyway**, run automatically on backend startup |
| Config | Environment variables (with sensible local dev defaults) |
| Wiring | Hand-written in `main()` (no DI container) |
| Scheduling | `ScheduledExecutorService` |
| Outbound HTTP | JDK `java.net.http.HttpClient` |
| Backend tests | **JUnit 6** (unit) + **Testcontainers** Postgres (full-server HTTP integration) |
| Frontend | **React + TypeScript + Vite** |
| Frontend package manager | **pnpm** |
| UI components | **Mantine** (no custom CSS files) |
| Charts | **Apache ECharts** via a small custom React wrapper |
| Frontend state & HTTP | **Zustand** + native `fetch` |
| Frontend validation & routing | **Zod**, **React Router** |
| Frontend tests | **Vitest** (+ React Testing Library when needed) |

## Backend

### Why Kotlin

- It's the language the developer knows best.
- **Risk check:** in December 2026 JetBrains announced a voluntary exit program and plans to shrink. Kotlin itself is low risk: it's open source (Apache 2.0), governed by the Kotlin Foundation (JetBrains + Google), essential to Android, and interoperates directly with Java. The **web side of Kotlin Multiplatform** is riskier, which is one reason we don't use it (see below).
- We avoid unnecessary JetBrains-only libraries—one reason for **Jdbi3** over Exposed and **Javalin** over Ktor.

### Why Javalin

Considered: **Spring Boot** (too big; the developer doesn't like it), **Ktor** (built around coroutines and maintained by JetBrains), **http4k** (functional style takes adjusting to).

Javalin:
- The lightest option: routing, JSON, and the Jetty server. Nothing happens that we didn't write.
- Blocking code on **JDK 25 virtual threads** is enough. The app has few users and makes a handful of external calls a day, so coroutines aren't needed.
- Not tied to JetBrains.

### Why Jdbi3

Because user data lives in a single `JSONB` column, the relational schema is tiny (a few tables and straightforward queries).
- **jOOQ** shines on large relational schemas with complex joins, but its code-generation pipeline adds build complexity we don't need.
- **Hibernate/JPA** is too heavy and a poor fit for JSONB documents.
- **Jdbi3** is mature, widely used in the non-Spring JVM ecosystem, requires zero code generation or Maven plugins, and maps plain SQL straight into Kotlin data classes via `jdbi3-kotlin`.

### Other backend choices

| Choice | Why |
|---|---|
| **JDK 25 LTS** | Current LTS; mature virtual threads without `synchronized` carrier-thread pinning on JDBC/HikariCP. |
| **Maven** | Standard, predictable build without Gradle DSL complexity. |
| **Jackson** | Javalin's default. Needs the Kotlin and Java-time (`jsr310`) modules. |
| **HikariCP** | Standard JDBC connection pool. |
| **Flyway (on startup)** | Plain SQL migrations executed programmatically when the backend starts—zero extra manual migration commands locally or in production. |
| **Postgres everywhere** | Same database in development, tests, and production; native `JSONB` for user documents. |
| **Env vars for config** | Simplest; no config library. |
| **Hand-written wiring in `main()`** | No DI container at this size. |
| **`ScheduledExecutorService`** | Enough for the daily price refresh job. |
| **`java.net.http.HttpClient`** | Built into the JDK; enough for the few market-data APIs. |

### Why not Kotlin Multiplatform (for now)

Multiplatform would let calculation code run in the browser, but adds ongoing cost: multi-target builds, no `java.*` APIs in shared code, `@JsExport` friction, and extra build complexity. We don't need it because **projections are computed locally in the browser** as plain TypeScript (financial data never leaves the user's device for forecasting) and there is no calculation engine to share. The backend keeps only the user document model for parsing and future cloud save.

### Separation of concerns (backend)

Business logic, HTTP wiring, database access, and external provider I/O stay strictly separated:

```
domain/
  doc/          document model, validation, schema migrations
  portfolio/    valuation of holdings (fixed-deposit math, net worth)
application/    use-case orchestration (connects domain, persistence, and market data)
api/            Javalin routes, request/response wiring, HTTP status mapping
persistence/    Jdbi3 repositories, Flyway startup wiring, Postgres access
providers/      PriceProvider adapters (Yahoo, Tiingo, CoinGecko, FRED) and daily scheduler
```

Rules:
- **`domain/` is completely pure:** no Javalin, no Jdbi3, no HTTP clients, no filesystem or clock I/O. Every rule and calculation is fast to unit-test in isolation.
- **`application/` owns orchestration:** use cases (e.g. valuing a portfolio with cached prices) live here so business flow never leaks into `api/` route handlers.
- **`api/`, `persistence/`, and `providers/` are thin adapters** wired together in `main()`.

## Frontend

### Why React + Vite + pnpm

- React has the largest ecosystem and strongest tooling support.
- Vite builds static assets that Javalin serves directly in production. Not **Next.js**: we already have a backend and don't need SSR.
- `pnpm` is fast, strict about dependencies, and simple to run locally.

### Why Mantine instead of Tailwind

**Tailwind** is a styling utility system where you write all styling as class names. **Mantine** is a full component library (inputs, tables, date pickers, modals, layouts) that looks clean out of the box with layout via props. The goal is **no custom CSS files** (only Mantine's built-in stylesheet imported once at the app entrypoint). Theming is a single `createTheme({...})` object.

**Migration path** (e.g., to shadcn/ui + Tailwind later):
1. Logic stays out of components: state (Zustand), validation (Zod), and API/storage adapters are plain TypeScript modules.
2. Charts (ECharts) don't depend on Mantine.
3. Only widely reused inputs get thin wrappers (`MoneyInput`, `PercentInput`, etc.).
4. Layout stays confined to a few page-level components (`AppShell`, page layouts).

### Why Zustand only + native `fetch`

In anonymous mode, the user's financial document lives in `localStorage` rather than on a server. Using **Zustand** as the single frontend state manager avoids splitting ownership between a client store and a server-cache library (like TanStack Query). A small native `fetch` client (using `AbortController` to cancel stale requests) is plenty for the handful of backend endpoints.

### Why direct Apache ECharts

Apache ECharts fits financial charts well (projection fan charts with percentile bands, stacked net worth over time, allocation donuts/treemaps, FI progress). We wrap `echarts` directly in a small React component (`useRef` + `useEffect` + `ResizeObserver`) instead of using `echarts-for-react`, which is poorly maintained.

### Separation of concerns (frontend)

- **Pure calculation module (`src/domain/projection.ts`):** deterministic projections, monthly-contribution compounding, and FI target detection are pure TypeScript functions with no React or network dependencies. Financial data stays in the browser, so nothing is posted to the backend for forecasting.
- **Display-only UI components:** components render state and emit user actions. No financial math lives inside React components; they call the pure calculation module.
- **Zustand store:** holds the active document, current market prices, and locally computed projection results.
- **Adapters (`storage/`, `api/`):** isolate `localStorage` / file export-import and `fetch` HTTP calls from React components.

## Testing

Backend and frontend are tested independently. No combined FE+BE end-to-end test suite is built initially.

- **Backend — Unit tests (`JUnit 6`):** fast, pure tests covering `domain/` (document model and validation) with no Docker or HTTP server. Unit tests live in `backend/src/test/kotlin/` and run with `mvn -f backend/pom.xml test`.
- **Backend — Integration tests (`JUnit 6` + `Testcontainers` Postgres):** boot the real Javalin server against a Testcontainers Postgres instance (with Flyway migrations applied) and call the HTTP endpoints from test code using JDK `HttpClient`. Integration tests live in `backend/src/integrationTest/kotlin/`, are tagged `@Tag("integration")`, and run with `mvn -f backend/pom.xml verify`.
- **Frontend — Unit & contract tests (`Vitest`):** runs store logic tests, pure projection math tests, Zod schema validation, and shared fixture contract tests via `pnpm test` (add React Testing Library when interactive component tests are needed).

## Repository layout & running locally

```
fireup/
  backend/              Kotlin + Maven backend
  frontend/             React + TypeScript + Vite + pnpm frontend
  docs/                 Documentation and architecture notes
  fixtures/             Shared JSON fixtures for Kotlin/Zod contract tests
  docker-compose.yml    Local Postgres instance
```

### Local development

```
Vite dev server (:5173)  ──/api/* proxy──▶  Javalin (:8080)  ──▶  Postgres (Docker)
```

Running the full app locally takes three commands:
1. **Start database:** `docker compose up -d`
2. **Start backend:** one Maven command in `backend/` (runs Flyway migrations on startup and listens on `:8080`)
3. **Start frontend:** `pnpm --dir frontend dev` (listens on `:5173` and proxies `/api/*` to `:8080`)

Because Vite proxies `/api/*` to Javalin, the browser sees a single origin—no CORS setup is needed and cookies work the same way as in production.

### Production

`pnpm --dir frontend build` produces static files that Javalin serves alongside `/api/*`, packaged as a single JAR or Docker image.
