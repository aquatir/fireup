# Implementation info

> **About this document:** Captures the domain design, data model, calculation boundaries, schema migration rules, contract sync approach, market data sourcing, and deferred features for Fireup. For technology choices, layer separation, build/test tooling, and local run setup, see [`tech-stack.md`](./tech-stack.md).

_Written 2026-12-13. Nothing here is implemented yet._

## Core design: the user's data is one JSON document

All of a user's financial facts (accounts, holdings, fixed-deposit terms, assumption overrides, contributions, snapshots) live in **one versioned JSON document**. The same document shape works in every mode:

| Mode | Where the document lives |
|---|---|
| Anonymous (default) | The browser's `localStorage` (IndexedDB via Dexie if it grows). Nothing is stored on the server. |
| Signed in, cloud saving | A `JSONB` column in Postgres, loaded and saved through `GET`/`PUT /api/doc` |
| Export / import | A `.json` file the user downloads or uploads |

The frontend behaves the same in every mode; only the persistence adapter behind the Zustand store changes.

```sql
user_documents (
  user_id        uuid primary key,
  schema_version int,
  revision       bigint,      -- increments on every save
  doc            jsonb,
  updated_at     timestamptz
)
```

### Document modeling & rules

- **Store the document as-is; don't normalize it into tables.** There is no ORM/table-mapping layer to keep in sync. If cross-user queries are ever needed, Postgres can query `JSONB` directly or we can project into dedicated tables then.
- **Polymorphic accounts:** accounts are modeled as a discriminated union by type—for example, a `Brokerage` account containing multiple `Holding`s, a `FixedDeposit` account with its own principal/rate/compounding/dates, crypto accounts, and cash accounts.
- **The document holds user facts only.** Prices and historical return series live in shared server tables and are combined on the backend during valuation and projection.
- **Money is serialized as strings** (`BigDecimal` in Kotlin) so values never lose precision in JavaScript.
- **Every user-owned table includes `user_id` from day one**, so multi-user hosting later requires no schema overhaul.
- **The document has a `currency` field (default `USD`)**, so adding currencies later means introducing an FX table rather than migrating all amounts.

## Schema migrations, sync, and snapshots

- **Pre-validation schema migration flow:** Local and exported `.json` documents can be months old, so Flyway cannot migrate them. When loading or importing a document:
  1. The frontend checks only a minimal envelope (`schemaVersion`) first—not the full current Zod schema.
  2. If `schemaVersion` is older than current, the frontend sends the raw document to the backend (`migrate(doc, fromVersion)`) and receives the upgraded document.
  3. The frontend then validates the upgraded document against the full current Zod schema.
- **Saves from multiple devices & autosave:**
  - Cloud saves send `If-Match: <revision>`; the server rejects stale saves with `409 Conflict`, and the user chooses which version to keep.
  - Zustand autosave is **debounced and serialized** (at most one `PUT /api/doc` in flight at a time, waiting for the updated `revision` before sending the next change) so rapid edits never cause self-inflicted `409` conflicts.
- **Moving from local to cloud:** On first sign-in, upload the local document. If a cloud document already exists, ask which one to keep.
- **Snapshots in anonymous mode:** The server does not store anonymous users' net worth. When the app opens and the last recorded snapshot is more than ~1 month old, the frontend appends a fresh snapshot to the local document (from locally entered balances, or a backend valuation against cached prices once market data exists).

## Keeping Kotlin and TypeScript in sync

The document schema is defined in two places:
- **Backend:** Kotlin data classes + sealed interfaces (serialized with Jackson).
- **Frontend:** Zod schemas (inferring TypeScript types).

Both are maintained by hand and verified by **shared contract tests**: sample JSON documents in `fixtures/` must deserialize cleanly with Jackson (JUnit) *and* validate cleanly with Zod (Vitest).

If the schema grows large enough that hand-syncing becomes tedious, switch to generating JSON Schema from Kotlin (`victools` jsonschema-generator) and generating TypeScript types (`json-schema-to-typescript`).

## Calculation ownership

**Financial data never leaves the browser for forecasting.** Users are wary of sending financial facts to a server, so projections are computed locally on the frontend.

- `frontend/src/domain/projection.ts` implements deterministic projections as pure TypeScript functions: snapshot aggregation, monthly-contribution compounding of the brokerage bucket, annual compounding of fixed deposits and cash, and FI target detection.
- The backend keeps the `UserDocument` model (Kotlin data classes + Jackson) because it will own cloud save later; it currently serves no projection or valuation data.
- Charts are display-only: React components render the pure module's results and never implement the math themselves.
- When server-side valuation from cached market prices is added later, keep prices (shared market data) clearly separate from the user's financial facts.

## Market and returns data

### Curated v1 ticker catalog

To keep market data simple and predictable (especially in anonymous mode where the server doesn't know what users hold), v1 refreshes a curated catalog of instruments:
- **ETFs:** `VOO`, `VTI`, `VXUS`, `SCHD`, `QQQM`
- **Crypto:** `BTC`, `ETH`

### Data sources

| Need | Source |
|---|---|
| ETF prices (current and history, dividend-adjusted) | **Yahoo Finance** chart endpoint (unofficial, free, no key). Yahoo is currently the only configured stock-price provider; failed syncs are retried on the next scheduled run. |
| Crypto prices | **CoinGecko** (free API) |
| Long-run historical returns (for Monte Carlo) | **Damodaran** annual returns (NYU, since 1928) and **Shiller** data (since 1871), imported into a Postgres table. |
| Default return assumptions | Editable presets informed by Vanguard / BlackRock / JPMorgan capital market assumptions. |
| Inflation and rates | **FRED** API |
| Fixed deposits | No external API. Entered by hand (principal, rate, compounding, dates) and calculated on the backend. |
| FX (later, when multi-currency is added) | **Frankfurter** (European Central Bank rates) |

Rules:
- Each external source sits behind a **`PriceProvider` interface**, because unofficial APIs such as Yahoo can break without notice.
- A daily scheduled job fetches prices for the curated catalog and caches them in Postgres. **The frontend never calls third-party APIs**; it reads cached data via `GET /api/prices`.
- Projections use **real (inflation-adjusted) returns** by default.

## Deferred scope

### Auth (later)

- **Sign in with Google** via Google Identity Services: the frontend sends the Google ID token to `POST /api/auth/google`; the backend verifies it with **nimbus-jose-jwt** against Google's public keys, finds or creates the user, and sets its own session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`).
- The `users` table keys accounts by `provider` + `provider_subject` so additional providers can be added without schema changes.
- If more sign-in methods are needed later: **Firebase Auth**, **Clerk**, or **WorkOS AuthKit** (same JWT verification flow). No Keycloak.

### Payments (out of scope)

Not planned for now. Cloud saving will be available to signed-in users or gated behind a simple database flag. When payments are added, use a `subscription_status` column and a single webhook endpoint with **Stripe** (Checkout + Customer Portal) or a merchant of record (**Paddle** / **Polar**).

### Multi-currency (later)

v1 is **USD only**. Because `currency` is already on the document, multi-currency support later only requires adding FX rates (Frankfurter) and currency conversion in `domain/portfolio/`.

## Suggested first milestone

- Maven + Javalin + Postgres (Docker) + Flyway-on-startup + Jdbi3 skeleton.
- Document model (Kotlin + Zod) with shared `fixtures/` contract tests in JUnit and Vitest.
- Daily price fetch and cache for the curated catalog (`VOO`, `VTI`, `VXUS`, `SCHD`, `QQQM`, `BTC`, `ETH`).
- Holdings page backed by Zustand + `localStorage`.
- Frontend-computed deterministic projection chart (pure TypeScript module + direct ECharts wrapper) with an editable monthly contribution and FI target marker.
- Unit tests for `domain/` and a Testcontainers full-server HTTP integration test.
