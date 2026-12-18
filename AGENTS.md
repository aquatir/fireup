# Repository layout

- `backend/` — Kotlin + Maven HTTP server, business logic, and database access.
- `frontend/` — React + TypeScript + Vite web application.
- `docs/` — Project documentation and architecture notes (see `docs/AGENTS.md`).
- `fixtures/` — Shared JSON documents used by backend and frontend contract tests.

# Agentic Workflow

- Plans may be implemented by a smaller, faster coding model.
- Every plan must be self-contained and concrete: specify exact file paths, package/class/function signatures, key dependency coordinates and API/config gotchas, JSON/SQL contracts, and exact verification commands with expected outputs so the implementing model does not need to guess.
- Always expand plans as much as possible assuming a weaker model will implement them: spell out every step, exact code/signature/JSON shape, edge cases, and verification commands instead of leaving details implicit.
- When executing a plan, first save the plan into the ignored folder `.agents/plan` with a name formatted as `yyyy-mm-dd-hh:mm-%short-description%.md`, for example `2026-12-13-14:30-initial-backend-setup.md`.

## Backend

- Code changes must be validated with unit tests (`mvn -f backend/pom.xml test`).
- After the work is done, all integration tests must run as well (`mvn -f backend/pom.xml verify`).
- Backend integration tests live in `backend/src/integrationTest/kotlin/` and must extend `IntegrationTestBase`.
- `IntegrationTestBase` owns the shared Testcontainers Postgres instance, WireMock server, app lifecycle, WireMock reset, and database truncation. Do not start/stop `App`, WireMock, or containers in individual integration test classes, and do not truncate tables or reset WireMock there.
- Individual integration test classes should only configure the WireMock stubs they need (for example in a class-level `@BeforeEach`), override `priceSyncConfig()` when provider URLs must point at WireMock, insert/query database state as test data, and call HTTP APIs. Override `appEnv` only when testing environment-specific behavior such as `PROD` routes.

## Frontend

- Validate code changes after every edit with type-checking and unit tests (`pnpm --dir frontend typecheck` and `pnpm --dir frontend test`).
- Before finishing, verify the production build succeeds (`pnpm --dir frontend build`).
