# Starting Fireup

## Prerequisites

- **Docker** (for local PostgreSQL)
- **JDK 25** and **Maven** (for the Kotlin/Javalin backend)
- **Node.js** and **pnpm** (for the React/TypeScript/Vite frontend)

## Start locally

### Option 1: Start everything together

Run PostgreSQL (Docker Compose), the backend (`:8080`), and the frontend (`:5173`) with one script:

```bash
./all-start.sh
```

Then open <http://localhost:5173> in your browser. Vite proxies `/api/*` requests to the backend on `http://localhost:8080`.

### Option 2: Start each service separately

1. Start Postgres:
   ```bash
   docker compose up -d
   ```
2. Start the backend (`http://localhost:8080`):
   ```bash
   ./be-start.sh
   ```
3. Start the frontend (`http://localhost:5173`):
   ```bash
   ./fe-start.sh
   ```

## Environment variables

Create an optional `.env` file in the project root to override the default configuration:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | HTTP port for the backend server (also used by the Vite `/api` proxy) |
| `DB_URL` | `jdbc:postgresql://localhost:5432/fireup` | JDBC connection URL for Postgres |
| `DB_USER` | `fireup` | Postgres database user |
| `DB_PASSWORD` | `fireup` | Postgres database password |
| `APP_ENV` | `DEV` | Application environment (`DEV` or `PROD`). Dev-only endpoints such as `/api/prices/*` are registered only in `DEV` |
| `PRICE_SYNC_ENABLED` | `true` | Enable or disable the background stock price sync job |
| `PRICE_SYNC_INTERVAL_HOURS` | `1` | How often (in hours) the stock price sync job runs |
| `TRACKED_TICKERS` | `SPY,VOO,VTI,VXUS,QQQ,QQQM,SCHD,SPMO` | Comma-separated list of stock/ETF tickers to track and backfill |
| `YAHOO_BASE_URL` | `https://query1.finance.yahoo.com` | Base URL for the Yahoo Finance price provider |
| `STOOQ_BASE_URL` | `https://stooq.com` | Base URL for the Stooq fallback price provider |
