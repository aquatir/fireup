# Repository layout

- `backend/` — Kotlin + Maven HTTP server, business logic, and database access.
- `frontend/` — React + TypeScript + Vite web application.
- `docs/` — Project documentation and architecture notes (see `docs/AGENTS.md`).
- `fixtures/` — Shared JSON documents used by backend and frontend contract tests.

# Agentic Workflow

- Plans may be implemented by a smaller, faster coding model.
- Every plan must be self-contained and concrete: specify exact file paths, package/class/function signatures, key dependency coordinates and API/config gotchas, JSON/SQL contracts, and exact verification commands with expected outputs so the implementing model does not need to guess.
